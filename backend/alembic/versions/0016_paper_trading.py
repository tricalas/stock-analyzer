"""Keep automatic simulations completely separate from manual positions."""
from alembic import op
import sqlalchemy as sa

revision = '0016_paper_trading'
down_revision = '0015_trade_positions'
branch_labels = None
depends_on = None


def upgrade():
    inspector = sa.inspect(op.get_bind())
    if not inspector.has_table('paper_sessions'):
        op.create_table('paper_sessions',
            sa.Column('user_id', sa.Integer, sa.ForeignKey('users.id', ondelete='CASCADE'), primary_key=True),
            sa.Column('market', sa.String(10), primary_key=True),
            sa.Column('day', sa.Date, primary_key=True),
            sa.Column('target', sa.Date, nullable=False),
            sa.Column('plan', sa.JSON, nullable=False),
            sa.Column('outcome', sa.JSON))
    if inspector.has_table('paper_positions'):
        return
    op.create_table('paper_positions',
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
        sa.Column('close_reason', sa.String(100)),
        sa.UniqueConstraint('user_id', 'market', 'bought', name='uq_paper_day'),
        sa.UniqueConstraint('user_id', 'stock_id', 'breakout', name='uq_paper_breakout'))


def downgrade():
    raise RuntimeError('Restore a backup to preserve paper trading history.')
