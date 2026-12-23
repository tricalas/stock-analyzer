"""Personal A-strategy fill records. Existing accounts start empty."""
from alembic import op
import sqlalchemy as sa

revision = '0015_trade_positions'
down_revision = '0014_google_login'
branch_labels = None
depends_on = None


def upgrade():
    if sa.inspect(op.get_bind()).has_table('trade_positions'):
        return  # 0001 creates current metadata on a fresh installation.
    op.create_table('trade_positions',
        sa.Column('id', sa.Integer, primary_key=True),
        sa.Column('user_id', sa.Integer, sa.ForeignKey('users.id', ondelete='CASCADE'), nullable=False),
        sa.Column('market', sa.String(10), nullable=False),
        sa.Column('stock_id', sa.Integer, sa.ForeignKey('stocks.id'), nullable=False),
        sa.Column('breakout', sa.Date),
        sa.Column('bought', sa.Date, nullable=False),
        sa.Column('price', sa.Float, nullable=False),
        sa.Column('quantity', sa.Integer, nullable=False),
        sa.Column('partial', sa.Date),
        sa.Column('partial_price', sa.Float),
        sa.Column('closed', sa.Date),
        sa.Column('close_price', sa.Float),
        sa.UniqueConstraint('user_id', 'market', 'bought', name='uq_trade_day'),
        sa.UniqueConstraint('user_id', 'stock_id', 'breakout', name='uq_trade_breakout'))


def downgrade():
    raise RuntimeError('Preserve user trade history. Restore a backup to revert.')
