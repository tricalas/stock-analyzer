"""Preserve weekly selections and their point-in-time evidence."""
from alembic import op
from app.models import WeeklyRecommendation, WeeklyRecommendationItem

revision = '0008_weekly_recommendations'
down_revision = '0007_ma20090_snapshots'
branch_labels = None
depends_on = None


def upgrade():
    for model in (WeeklyRecommendation, WeeklyRecommendationItem):
        model.__table__.create(op.get_bind(), checkfirst=True)


def downgrade():
    raise RuntimeError('Preserve published weekly reports; restore a backup for rollback')
