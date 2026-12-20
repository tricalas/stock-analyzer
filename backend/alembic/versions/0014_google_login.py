"""Allow one Google identity per existing account, preserving personal user tokens."""
import sqlalchemy as sa
from alembic import op

revision = '0014_google_login'
down_revision = '0013_kr_ma90_snapshots'
branch_labels = None
depends_on = None


def upgrade():
    inspector = sa.inspect(op.get_bind())
    columns = {c['name'] for c in inspector.get_columns('users')}
    indexes = {i['name'] for i in inspector.get_indexes('users')}
    for name, length in (('google_email', 254), ('google_sub', 255)):
        if name not in columns:
            op.add_column('users', sa.Column(name, sa.String(length), nullable=True))
        index = f'ix_users_{name}'
        if index not in indexes:
            op.create_index(index, 'users', [name], unique=True)


def downgrade():
    raise RuntimeError('Removing Google bindings would restore PIN access. Restore a backup instead.')
