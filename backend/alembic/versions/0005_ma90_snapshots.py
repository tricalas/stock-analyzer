"""Persist dated, closed-session MA90 screening and weekly comparisons."""
from alembic import op
from app.models import Ma90Snapshot, Ma90SnapshotItem

revision = '0005_ma90_snapshots'
down_revision = '0004_token_refresh_state'
branch_labels = None
depends_on = None


def upgrade():
    for model in (Ma90Snapshot, Ma90SnapshotItem):
        model.__table__.create(op.get_bind(), checkfirst=True)


def downgrade():
    raise RuntimeError('Preserve dated screening records; restore a backup for rollback')
