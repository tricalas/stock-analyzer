"""Store joint MA200/MA90 records independently of the old single-MA200 archive."""
from alembic import op
from app.models import Ma20090Snapshot, Ma20090SnapshotItem

revision = '0007_ma20090_snapshots'
down_revision = '0006_ma200_snapshots'
branch_labels = None
depends_on = None


def upgrade():
    for model in (Ma20090Snapshot, Ma20090SnapshotItem):
        model.__table__.create(op.get_bind(), checkfirst=True)


def downgrade():
    raise RuntimeError('Preserve dated screening records; restore a backup for rollback')
