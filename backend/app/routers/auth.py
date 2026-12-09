from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.auth import create_access_token, hash_password, verify_password
from app.db import get_db
from app.models import User
from app.schemas import TokenOut, UserLoginIn, UserRegisterIn

router = APIRouter(prefix="/api/v1/auth", tags=["auth"])


@router.post("/register", response_model=TokenOut, status_code=status.HTTP_201_CREATED)
def register(body: UserRegisterIn, db: Session = Depends(get_db)):
    if db.query(User).filter(User.email == body.email.lower()).first():
        raise HTTPException(status_code=409, detail="Email already registered")
    user = User(
        email=body.email.lower(),
        name=body.name,
        password_hash=hash_password(body.password),
        language=body.language,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    token = create_access_token(user.id, user.email)
    return TokenOut(access_token=token, user_id=user.id, name=user.name, language=user.language)


@router.post("/login", response_model=TokenOut)
def login(body: UserLoginIn, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.email == body.email.lower()).first()
    if not user or not verify_password(body.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Invalid email or password")
    token = create_access_token(user.id, user.email)
    return TokenOut(access_token=token, user_id=user.id, name=user.name, language=user.language)


@router.post("/guest", response_model=TokenOut)
def guest_session(db: Session = Depends(get_db)):
    email = "guest@agriguard.local"
    user = db.query(User).filter(User.email == email).first()
    if not user:
        user = User(
            email=email,
            name="AgriGuard User",
            password_hash=hash_password("guest-auto-session"),
            language="bn",
        )
        db.add(user)
        db.commit()
        db.refresh(user)
    token = create_access_token(user.id, user.email)
    return TokenOut(access_token=token, user_id=user.id, name=user.name, language=user.language)
