"""Store Korea's immutable weekly reports alongside the US archive."""
from alembic import op
from app.models import KoreanWeeklyPatternReport, KoreanWeeklyPatternItem

revision = '0011_kr_weekly_patterns'
down_revision = '0010_ranked_collection'
branch_labels = None
depends_on = None


def upgrade():
    for model in (KoreanWeeklyPatternReport, KoreanWeeklyPatternItem):
        model.__table__.create(op.get_bind(), checkfirst=True)


def downgrade():
    for model in (KoreanWeeklyPatternItem, KoreanWeeklyPatternReport):
        model.__table__.drop(op.get_bind(), checkfirst=True)
