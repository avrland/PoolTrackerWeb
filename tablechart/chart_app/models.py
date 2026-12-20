from django.db import models


class PageView(models.Model):
    """One navigation. Story updates carry cumulative progress for this UUID."""
    id = models.UUIDField(primary_key=True)
    visit = models.UUIDField()
    created = models.DateTimeField(auto_now_add=True, db_index=True)
    page = models.CharField(max_length=16)
    source = models.CharField(max_length=16)
    mobile = models.BooleanField()
    slides = models.PositiveSmallIntegerField(default=0)
    seconds = models.PositiveSmallIntegerField(default=0)
