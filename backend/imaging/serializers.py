from rest_framework import serializers
from .models import DicomImage


class DicomImageSerializer(serializers.ModelSerializer):
    class Meta:
        model = DicomImage
        fields = '__all__'
        read_only_fields = (
            'upload_date', 'original_name', 'modality', 'study_date',
            'width', 'height', 'depth',
        )
