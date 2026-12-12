from django.contrib import admin
from .models import DicomImage


@admin.register(DicomImage)
class DicomImageAdmin(admin.ModelAdmin):
    list_display = ('id', 'original_name', 'patient_name', 'modality', 'depth', 'upload_date')
