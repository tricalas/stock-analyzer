"""Track market-specific runs and atomically published collection membership."""
from alembic import op
import sqlalchemy as sa

revision = '0010_ranked_collection'
down_revision = '0009_weekly_patterns'
branch_labels = None
depends_on = None


def upgrade():
    for table, column in (
        ('stocks', sa.Column('collection_rank', sa.Integer())),
        ('pipeline_runs', sa.Column('market', sa.String(2), nullable=False, server_default='US')),
        ('pipeline_runs', sa.Column('quote_attempts', sa.Integer(), nullable=False, server_default='0')),
    ):
        if column.name not in {c['name'] for c in sa.inspect(op.get_bind()).get_columns(table)}:
            op.add_column(table, column)


def downgrade():
    op.drop_column('pipeline_runs', 'quote_attempts')
    op.drop_column('pipeline_runs', 'market')
    op.drop_column('stocks', 'collection_rank')
