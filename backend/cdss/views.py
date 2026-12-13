from PIL import Image
from rest_framework.decorators import api_view, parser_classes, permission_classes
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.response import Response

from staff.permissions import IsDoctorOnly

from .utils import get_overlay_base64, predict_caries_mask


@api_view(['POST'])
@parser_classes([MultiPartParser, FormParser])
@permission_classes([IsDoctorOnly])
def predict_view(request):
    """
    AI caries detection (doctors only).
    Body: multipart form with the X-ray in the "image" field.
    Returns the X-ray with suspected caries drawn in red, plus a confidence score.
    """
    if 'image' not in request.FILES:
        return Response({'error': 'No image provided'}, status=400)

    try:
        img = Image.open(request.FILES['image']).convert('L')  # grayscale
    except Exception:
        return Response({'error': 'Invalid image format'}, status=400)

    try:
        mask, confidence = predict_caries_mask(img)
        overlay_b64 = get_overlay_base64(img, mask)
    except Exception as exc:
        return Response({'error': f'Model inference failed: {exc}'}, status=500)

    return Response({
        'success': True,
        'image': f"data:image/png;base64,{overlay_b64}",
        'confidence': float(confidence),
    })
