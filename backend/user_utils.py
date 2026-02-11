import asyncio
import sys
from motor.motor_asyncio import AsyncIOMotorClient
from passlib.context import CryptContext
import os

MONGO_URL = os.getenv("MONGO_URL", "mongodb://localhost:27018")
pwd_context = CryptContext(schemes=["argon2"], deprecated="auto")

async def create_admin(email: str, password: str):
    client = AsyncIOMotorClient(MONGO_URL)
    db = client.userdb
    users_collection = db.users
    
    existing = await users_collection.find_one({"email": email})
    if existing:
        await users_collection.update_one({"email": email}, {"$set": {"is_admin": True}})
        print(f"User {email} updated to admin")
    else:
        hashed_password = pwd_context.hash(password)
        await users_collection.insert_one({"email": email, "password": hashed_password, "is_admin": True})
        print(f"Admin user {email} created")
    
    client.close()

async def create_user(email: str, password: str):
    client = AsyncIOMotorClient(MONGO_URL)
    db = client.userdb
    users_collection = db.users
    
    existing = await users_collection.find_one({"email": email})
    if existing:
        print(f"User {email} already exists")
    else:
        hashed_password = pwd_context.hash(password)
        await users_collection.insert_one({"email": email, "password": hashed_password, "is_admin": False})
        print(f"User {email} created")
    
    client.close()

async def remove_user(email: str):
    client = AsyncIOMotorClient(MONGO_URL)
    db = client.userdb
    users_collection = db.users
    
    result = await users_collection.delete_one({"email": email})
    if result.deleted_count > 0:
        print(f"User {email} removed")
    else:
        print(f"User {email} not found")
    
    client.close()

async def list_users():
    client = AsyncIOMotorClient(MONGO_URL)
    db = client.userdb
    users_collection = db.users
    
    users = await users_collection.find({}, {"password": 0}).to_list(None)
    
    print(f"Total users: {len(users)}\n")
    for user in users:
        admin_status = "Admin" if user.get("is_admin", False) else "User"
        print(f"Email: {user['email']}, Role: {admin_status}")
    
    client.close()

if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("Usage:")
        print("  python user_utils.py create-admin <email> <password>")
        print("  python user_utils.py create-user <email> <password>")
        print("  python user_utils.py remove-user <email>")
        print("  python user_utils.py list-users")
        sys.exit(1)
    
    command = sys.argv[1]
    
    if command == "create-admin":
        if len(sys.argv) != 4:
            print("Usage: python user_utils.py create-admin <email> <password>")
            sys.exit(1)
        asyncio.run(create_admin(sys.argv[2], sys.argv[3]))
    elif command == "create-user":
        if len(sys.argv) != 4:
            print("Usage: python user_utils.py create-user <email> <password>")
            sys.exit(1)
        asyncio.run(create_user(sys.argv[2], sys.argv[3]))
    elif command == "remove-user":
        if len(sys.argv) != 3:
            print("Usage: python user_utils.py remove-user <email>")
            sys.exit(1)
        asyncio.run(remove_user(sys.argv[2]))
    elif command == "list-users":
        asyncio.run(list_users())
    else:
        print(f"Unknown command: {command}")
        print("Available commands: create-admin, create-user, remove-user, list-users")
        sys.exit(1)

# Usage examples:
# Create a regular user:
#   uv run python user_utils.py create-user user@example.com password123
#
# Create an admin user:
#   uv run python user_utils.py create-admin admin@example.com password123
#
# List all users:
#   uv run python user_utils.py list-users
#
# Delete a user:
#   uv run python user_utils.py remove-user user@example.com
