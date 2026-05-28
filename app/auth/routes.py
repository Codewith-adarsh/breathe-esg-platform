from fastapi import APIRouter

from .schemas import UserCreate, UserLogin
from .auth import (
    hash_password,
    verify_password,
    create_access_token
)

router = APIRouter()

fake_db = {}


@router.post("/signup")
def signup(user: UserCreate):

    if user.email in fake_db:
        return {
            "error": "User already exists"
        }

    fake_db[user.email] = hash_password(
        user.password
    )

    return {
        "message": "User created successfully"
    }


@router.post("/login")
def login(user: UserLogin):

    stored_password = fake_db.get(
        user.email
    )

    if not stored_password:
        return {
            "error": "Invalid email"
        }

    if not verify_password(
        user.password,
        stored_password
    ):
        return {
            "error": "Invalid password"
        }

    token = create_access_token({
        "sub": user.email
    })

    return {
        "access_token": token,
        "token_type": "bearer"
    }