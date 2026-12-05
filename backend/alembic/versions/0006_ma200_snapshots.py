"""Add independent MA200 history; preserve all MA90 snapshots."""
from alembic import op
import sqlalchemy as sa
from app.models import Ma200Snapshot, Ma200SnapshotItem

revision = '0006_ma200_snapshots'
down_revision = '0005_ma90_snapshots'
branch_labels = None
depends_on = None


def upgrade():
    if 'history_lookback_days' not in {c['name'] for c in sa.inspect(op.get_bind()).get_columns('stocks')}:
        op.add_column('stocks', sa.Column('history_lookback_days', sa.Integer(), nullable=False, server_default='0'))
    for model in (Ma200Snapshot, Ma200SnapshotItem):
        model.__table__.create(op.get_bind(), checkfirst=True)


def downgrade():
    raise RuntimeError('Preserve dated screening records; restore a backup for rollback')
