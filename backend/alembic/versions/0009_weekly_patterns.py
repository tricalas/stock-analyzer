"""Version the recovery pattern separately from previously published MA-only picks."""
from alembic import op
from app.models import WeeklyPatternReport, WeeklyPatternItem

revision = '0009_weekly_patterns'
down_revision = '0008_weekly_recommendations'
branch_labels = None
depends_on = None


def upgrade():
    for model in (WeeklyPatternReport, WeeklyPatternItem):
        model.__table__.create(op.get_bind(), checkfirst=True)


def downgrade():
    raise RuntimeError('Preserve both versions of published weekly reports; restore a backup for rollback')
