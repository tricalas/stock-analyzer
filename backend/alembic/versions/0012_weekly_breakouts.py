"""Keep MA90 breakout reports separate from the immutable recovery archives."""
from alembic import op
from app.models import WeeklyBreakoutReport, WeeklyBreakoutItem

revision = '0012_weekly_breakouts'
down_revision = '0011_kr_weekly_patterns'
branch_labels = None
depends_on = None


def upgrade():
    for model in (WeeklyBreakoutReport, WeeklyBreakoutItem):
        model.__table__.create(op.get_bind(), checkfirst=True)


def downgrade():
    for model in (WeeklyBreakoutItem, WeeklyBreakoutReport):
        model.__table__.drop(op.get_bind(), checkfirst=True)
