"""MA200 shares the dated screening contract with MA90."""
from app.routers.ma90 import create_router

router = create_router(200)
