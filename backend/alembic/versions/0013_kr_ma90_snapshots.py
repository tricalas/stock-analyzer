"""Store Korean MA90 snapshots independently of US trading sessions."""
from alembic import op
from app.models import KoreanMa90Snapshot, KoreanMa90SnapshotItem

revision = '0013_kr_ma90_snapshots'
down_revision = '0012_weekly_breakouts'
branch_labels = None
depends_on = None


def upgrade():
    for model in (KoreanMa90Snapshot, KoreanMa90SnapshotItem):
        model.__table__.create(op.get_bind(), checkfirst=True)


def downgrade():
    for model in (KoreanMa90SnapshotItem, KoreanMa90Snapshot):
        model.__table__.drop(op.get_bind(), checkfirst=True)
