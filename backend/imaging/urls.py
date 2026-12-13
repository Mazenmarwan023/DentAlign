from django.urls import path
from .views import UploadDicomView, ProcessDicomView, StudyListView, StudyDetailView

urlpatterns = [
    path('upload/', UploadDicomView.as_view(), name='dicom-upload'),
    path('studies/', StudyListView.as_view(), name='dicom-study-list'),
    path('studies/<int:pk>/', StudyDetailView.as_view(), name='dicom-study-detail'),
    path('process/', ProcessDicomView.as_view(), name='dicom-process'),
]
