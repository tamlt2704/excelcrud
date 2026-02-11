from fastapi import FastAPI, HTTPException, UploadFile, File, Depends, Header
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from motor.motor_asyncio import AsyncIOMotorClient
from passlib.context import CryptContext
import os
from io import BytesIO
from jose import JWTError, jwt
from datetime import datetime, timedelta
import pandas as pd

app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

MONGO_URL = os.getenv("MONGO_URL", "mongodb://localhost:27018")
SECRET_KEY = os.getenv("SECRET_KEY", "your-secret-key-change-in-production")
ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = 30
client = AsyncIOMotorClient(MONGO_URL)
db = client.userdb
users_collection = db.users
excel_files_collection = db.excel_files

pwd_context = CryptContext(schemes=["argon2"], deprecated="auto")

class UserRegister(BaseModel):
    email: str
    password: str

class UserLogin(BaseModel):
    email: str
    password: str

class RowData(BaseModel):
    data: dict

class SpaceCreate(BaseModel):
    name: str

class SpaceUpdate(BaseModel):
    name: str

class SubUserCreate(BaseModel):
    email: str
    password: str
    space_id: str
    permission: str  # 'view' or 'edit'

class PermissionUpdate(BaseModel):
    space_id: str
    permission: str

class NavigableUpdate(BaseModel):
    navigable: bool

def create_access_token(data: dict):
    to_encode = data.copy()
    expire = datetime.utcnow() + timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    to_encode.update({"exp": expire})
    return jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)

async def get_current_user(authorization: str = Header(...)):
    if not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Invalid authentication")
    
    token = authorization.replace("Bearer ", "")
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        email: str = payload.get("sub")
        if email is None:
            raise HTTPException(status_code=401, detail="Invalid token")
        return email
    except JWTError:
        raise HTTPException(status_code=401, detail="Invalid token")

async def get_owner_email(current_user: str):
    db_user = await users_collection.find_one({"email": current_user})
    if db_user and db_user.get("parent_user"):
        return db_user["parent_user"]
    return current_user

async def check_space_permission(current_user: str, space_id: str, required_permission: str):
    owner = await get_owner_email(current_user)
    if owner != current_user:
        db_user = await users_collection.find_one({"email": current_user})
        if not db_user:
            raise HTTPException(status_code=403, detail="Access denied")
        
        permissions = db_user.get("permissions", {})
        space_perm = permissions.get(space_id)
        
        if not space_perm:
            raise HTTPException(status_code=403, detail="No access to this space")
        
        if required_permission == "edit" and space_perm != "edit":
            raise HTTPException(status_code=403, detail="Edit permission required")
    
    return owner

async def get_current_admin(current_user: str = Depends(get_current_user)):
    db_user = await users_collection.find_one({"email": current_user})
    if not db_user or not db_user.get("is_admin", False):
        raise HTTPException(status_code=403, detail="Admin access required")
    return current_user

@app.post("/register")
async def register(user: UserRegister):
    existing = await users_collection.find_one({"email": user.email})
    if existing:
        raise HTTPException(status_code=400, detail="Email already exists")
    
    hashed_password = pwd_context.hash(user.password)
    await users_collection.insert_one({"email": user.email, "password": hashed_password, "is_admin": False})
    return {"message": "User registered successfully"}

@app.post("/login")
async def login(user: UserLogin):
    db_user = await users_collection.find_one({"email": user.email})
    if not db_user or not pwd_context.verify(user.password, db_user["password"]):
        raise HTTPException(status_code=401, detail="Invalid credentials")
    
    access_token = create_access_token(data={"sub": user.email})
    return {
        "access_token": access_token,
        "token_type": "bearer",
        "email": user.email,
        "is_admin": db_user.get("is_admin", False),
        "is_sub_user": "parent_user" in db_user
    }

@app.get("/admin/users")
async def list_users(current_admin: str = Depends(get_current_admin)):
    users = await users_collection.find({}, {"password": 0}).to_list(None)
    for user in users:
        user["_id"] = str(user["_id"])
    return {"users": users}

@app.get("/spaces")
async def list_spaces(current_user: str = Depends(get_current_user)):
    owner = await get_owner_email(current_user)
    spaces_collection = db.spaces
    spaces = await spaces_collection.find({"owner": owner}).to_list(None)
    
    db_user = await users_collection.find_one({"email": current_user})
    user_permissions = db_user.get("permissions", {}) if db_user else {}
    
    result_spaces = []
    for space in spaces:
        space_id = str(space["_id"])
        
        if owner != current_user and space_id not in user_permissions:
            continue
        
        space["_id"] = space_id
        space["permission"] = user_permissions.get(space_id, "edit") if owner != current_user else "edit"
        
        space_collection = db[f"{owner}_{space_id}"]
        files = await space_collection.find({}, {"metadata.rows": 1}).to_list(None)
        
        space["file_count"] = len(files)
        space["total_records"] = sum(f.get("metadata", {}).get("rows", 0) for f in files)
        result_spaces.append(space)
    
    return {"spaces": result_spaces}

@app.post("/spaces")
async def create_space(space: SpaceCreate, current_user: str = Depends(get_current_user)):
    spaces_collection = db.spaces
    existing = await spaces_collection.find_one({"owner": current_user, "name": space.name})
    if existing:
        raise HTTPException(status_code=400, detail="Space already exists")
    
    result = await spaces_collection.insert_one({
        "name": space.name,
        "owner": current_user,
        "created_at": datetime.utcnow()
    })
    return {"message": "Space created", "space_id": str(result.inserted_id), "name": space.name}

@app.put("/spaces/{space_id}")
async def update_space(space_id: str, space: SpaceUpdate, current_user: str = Depends(get_current_user)):
    from bson import ObjectId
    spaces_collection = db.spaces
    try:
        space_obj_id = ObjectId(space_id)
    except:
        raise HTTPException(status_code=400, detail="Invalid space ID")
    
    existing = await spaces_collection.find_one({"_id": space_obj_id, "owner": current_user})
    if not existing:
        raise HTTPException(status_code=404, detail="Space not found")
    
    duplicate = await spaces_collection.find_one({"owner": current_user, "name": space.name, "_id": {"$ne": space_obj_id}})
    if duplicate:
        raise HTTPException(status_code=400, detail="Space name already exists")
    
    await spaces_collection.update_one({"_id": space_obj_id}, {"$set": {"name": space.name}})
    return {"message": "Space updated"}

@app.delete("/spaces/{space_id}")
async def delete_space(space_id: str, current_user: str = Depends(get_current_user)):
    from bson import ObjectId
    spaces_collection = db.spaces
    try:
        space_obj_id = ObjectId(space_id)
    except:
        raise HTTPException(status_code=400, detail="Invalid space ID")
    
    space = await spaces_collection.find_one({"_id": space_obj_id, "owner": current_user})
    if not space:
        raise HTTPException(status_code=404, detail="Space not found")
    
    # Delete space data collection
    space_collection = db[f"{current_user}_{space_id}"]
    await space_collection.drop()
    
    # Delete lookup table
    lookup_collection = db[f"{current_user}_{space_id}_lookup"]
    await lookup_collection.drop()
    
    # Delete metadata collection
    metadata_collection = db[f"{current_user}_{space_id}_metadata"]
    await metadata_collection.drop()
    
    # Delete space document
    await spaces_collection.delete_one({"_id": space_obj_id})
    return {"message": "Space and all associated data deleted"}

@app.post("/sub-users")
async def create_sub_user(sub_user: SubUserCreate, current_user: str = Depends(get_current_user)):
    # Check if email already exists under this parent user
    existing = await users_collection.find_one({"email": sub_user.email, "parent_user": current_user})
    if existing:
        raise HTTPException(status_code=400, detail="Sub-user with this email already exists under your account")
    
    # Verify space exists and belongs to current user
    spaces_collection = db.spaces
    from bson import ObjectId
    try:
        space_obj_id = ObjectId(sub_user.space_id)
    except:
        raise HTTPException(status_code=400, detail="Invalid space ID")
    
    space = await spaces_collection.find_one({"_id": space_obj_id, "owner": current_user})
    if not space:
        raise HTTPException(status_code=400, detail="Space not found or you don't own it")
    
    hashed_password = pwd_context.hash(sub_user.password)
    await users_collection.insert_one({
        "email": sub_user.email,
        "password": hashed_password,
        "is_admin": False,
        "parent_user": current_user,
        "permissions": {sub_user.space_id: sub_user.permission}
    })
    return {"message": "Sub-user created successfully"}

@app.get("/sub-users")
async def list_sub_users(current_user: str = Depends(get_current_user)):
    sub_users = await users_collection.find({"parent_user": current_user}, {"password": 0}).to_list(None)
    for user in sub_users:
        user["_id"] = str(user["_id"])
    return {"sub_users": sub_users}

@app.put("/sub-users/{sub_user_id}/permissions")
async def update_sub_user_permission(sub_user_id: str, perm: PermissionUpdate, current_user: str = Depends(get_current_user)):
    from bson import ObjectId
    try:
        sub_user_obj_id = ObjectId(sub_user_id)
    except:
        raise HTTPException(status_code=400, detail="Invalid sub-user ID")
    
    sub_user = await users_collection.find_one({"_id": sub_user_obj_id, "parent_user": current_user})
    if not sub_user:
        raise HTTPException(status_code=404, detail="Sub-user not found")
    
    await users_collection.update_one(
        {"_id": sub_user_obj_id},
        {"$set": {f"permissions.{perm.space_id}": perm.permission}}
    )
    return {"message": "Permission updated"}

@app.get("/spaces/{space_id}/files")
async def list_space_files(space_id: str, current_user: str = Depends(get_current_user)):
    owner = await check_space_permission(current_user, space_id, "view")
    space_collection = db[f"{owner}_{space_id}"]
    files = await space_collection.find({}, {"data": 0}).to_list(None)
    
    # Build column to files mapping
    column_files = {}
    for file in files:
        if file.get("metadata") and file["metadata"].get("columns"):
            for col in file["metadata"]["columns"]:
                col_name = col["name"]
                if col_name not in column_files:
                    column_files[col_name] = []
                column_files[col_name].append(file["_id"])
    
    # Add related_files to each column
    for file in files:
        if file.get("metadata") and file["metadata"].get("columns"):
            for col in file["metadata"]["columns"]:
                col_name = col["name"]
                related = [f for f in column_files.get(col_name, []) if f != file["_id"]]
                col["related_files"] = related
        file["filename"] = file.pop("_id")
    
    return {"files": files}

@app.get("/spaces/{space_id}/files/{filename}")
async def get_space_file_data(space_id: str, filename: str, current_user: str = Depends(get_current_user)):
    owner = await check_space_permission(current_user, space_id, "view")
    space_collection = db[f"{owner}_{space_id}"]
    file_doc = await space_collection.find_one({"_id": filename})
    if not file_doc:
        raise HTTPException(status_code=404, detail="File not found")
    
    # Build column to files mapping for foreign key detection
    all_files = await space_collection.find({}, {"metadata.columns": 1}).to_list(None)
    column_files = {}
    for f in all_files:
        if f.get("metadata") and f["metadata"].get("columns"):
            for col in f["metadata"]["columns"]:
                col_name = col["name"]
                if col_name not in column_files:
                    column_files[col_name] = []
                column_files[col_name].append(f["_id"])
    
    # Add related_files and navigable to each column
    if file_doc.get("metadata") and file_doc["metadata"].get("columns"):
        for col in file_doc["metadata"]["columns"]:
            col_name = col["name"]
            related = [f for f in column_files.get(col_name, []) if f != filename]
            col["related_files"] = related
            col["navigable"] = col.get("navigable", len(related) > 0)
    
    return {"filename": filename, "metadata": file_doc["metadata"], "data": file_doc["data"]}

@app.post("/spaces/{space_id}/upload-excel")
async def upload_excel_to_space(space_id: str, file: UploadFile = File(...), current_user: str = Depends(get_current_user)):
    owner = await check_space_permission(current_user, space_id, "edit")
    if not file.filename.endswith(('.xlsx', '.xls', '.csv')):
        raise HTTPException(status_code=400, detail="Only Excel and CSV files are allowed")
    
    contents = await file.read()
    
    if file.filename.endswith('.csv'):
        df = pd.read_csv(BytesIO(contents))
    else:
        df = pd.read_excel(BytesIO(contents))
    
    space_collection = db[f"{owner}_{space_id}"]
    lookup_collection = db[f"{owner}_{space_id}_lookup"]
    metadata_collection = db[f"{owner}_{space_id}_metadata"]
    
    all_files = await space_collection.find({}, {"metadata.columns": 1}).to_list(None)
    all_columns = {}
    for f in all_files:
        if f.get("metadata") and f["metadata"].get("columns"):
            for c in f["metadata"]["columns"]:
                col_name = c["name"]
                if col_name not in all_columns:
                    all_columns[col_name] = []
                all_columns[col_name].append(f["_id"])
    
    is_master = 'id' in df.columns
    data_records = df.to_dict('records')
    
    if is_master:
        for record in data_records:
            record_id = str(record.get('id'))
            for col_name, col_value in record.items():
                if col_name != 'id' and col_name in all_columns:
                    await lookup_collection.update_one(
                        {"column": col_name, "id": record_id},
                        {"$set": {"column": col_name, "id": record_id, "value": col_value}},
                        upsert=True
                    )
    
    # Create or update column metadata for shared columns
    columns_metadata = []
    for col in df.columns:
        is_shared = col in all_columns and len(all_columns[col]) > 0
        
        # Detect if column is categorical
        unique_ratio = df[col].nunique() / len(df) if len(df) > 0 else 0
        is_category = unique_ratio < 0.5 and df[col].nunique() < 50
        
        if is_shared:
            # Get or create metadata ID for this column
            meta_doc = await metadata_collection.find_one({"column_name": col})
            if not meta_doc:
                result = await metadata_collection.insert_one({
                    "column_name": col,
                    "dtype": str(df[col].dtype),
                    "files": [file.filename],
                    "created_at": datetime.utcnow()
                })
                metadata_id = str(result.inserted_id)
            else:
                metadata_id = str(meta_doc["_id"])
                # Add this file to the list if not already there
                if file.filename not in meta_doc.get("files", []):
                    await metadata_collection.update_one(
                        {"_id": meta_doc["_id"]},
                        {"$addToSet": {"files": file.filename}}
                    )
        else:
            metadata_id = None
        
        columns_metadata.append({
            "name": col,
            "dtype": str(df[col].dtype),
            "foreign_key": is_shared,
            "is_master": is_master and col != 'id',
            "metadata_id": metadata_id,
            "is_category": is_category
        })
    
    metadata = {
        "columns": columns_metadata,
        "uploaded_at": datetime.utcnow(),
        "rows": len(df),
        "is_master": is_master
    }
    
    await space_collection.update_one(
        {"_id": file.filename},
        {"$set": {"metadata": metadata, "data": data_records}},
        upsert=True
    )
    
    return {
        "message": "File uploaded successfully",
        "filename": file.filename,
        "rows": len(df),
        "metadata": metadata
    }

@app.post("/spaces/{space_id}/files/{filename}/rows")
async def add_row_to_space(space_id: str, filename: str, row: RowData, current_user: str = Depends(get_current_user)):
    owner = await check_space_permission(current_user, space_id, "edit")
    space_collection = db[f"{owner}_{space_id}"]
    result = await space_collection.update_one(
        {"_id": filename},
        {"$push": {"data": row.data}, "$inc": {"metadata.rows": 1}}
    )
    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="File not found")
    return {"message": "Row added"}

@app.put("/spaces/{space_id}/files/{filename}/rows/{row_index}")
async def update_row_in_space(space_id: str, filename: str, row_index: int, row: RowData, current_user: str = Depends(get_current_user)):
    owner = await check_space_permission(current_user, space_id, "edit")
    space_collection = db[f"{owner}_{space_id}"]
    lookup_collection = db[f"{owner}_{space_id}_lookup"]
    
    file_doc = await space_collection.find_one({"_id": filename})
    if not file_doc:
        raise HTTPException(status_code=404, detail="File not found")
    
    old_data = file_doc["data"][row_index]
    is_master = file_doc.get("metadata", {}).get("is_master", False)
    
    # Update current file
    await space_collection.update_one(
        {"_id": filename},
        {"$set": {f"data.{row_index}": row.data}}
    )
    
    # If master table, update lookup and propagate
    if is_master and 'id' in old_data:
        record_id = str(old_data['id'])
        
        # Get the base name of the master table (e.g., "department" from "departments.csv")
        master_base = filename.replace('.csv', '').replace('.xlsx', '').replace('.xls', '').rstrip('s')
        id_column = f"{master_base}_id"
        
        for col_name, new_value in row.data.items():
            if col_name != 'id':
                old_value = old_data.get(col_name)
                
                if old_value != new_value:
                    # Update lookup table
                    await lookup_collection.update_one(
                        {"column": col_name, "id": record_id},
                        {"$set": {"value": new_value}},
                        upsert=True
                    )
                    
                    # Update all files that reference this master record
                    all_files = await space_collection.find({}).to_list(None)
                    for ref_file in all_files:
                        if ref_file["_id"] != filename:
                            updated = False
                            updated_data = []
                            
                            for ref_row in ref_file.get("data", []):
                                # Check if this row has the ID column and it matches our record
                                if id_column in ref_row and str(ref_row[id_column]) == record_id:
                                    # Update the corresponding column if it exists
                                    if col_name in ref_row:
                                        ref_row[col_name] = new_value
                                        updated = True
                                updated_data.append(ref_row)
                            
                            if updated:
                                await space_collection.update_one(
                                    {"_id": ref_file["_id"]},
                                    {"$set": {"data": updated_data}}
                                )
    
    return {"message": "Row updated"}

@app.get("/spaces/{space_id}/lookup/{column_name}")
async def get_lookup_values(space_id: str, column_name: str, current_user: str = Depends(get_current_user)):
    owner = await check_space_permission(current_user, space_id, "view")
    lookup_collection = db[f"{owner}_{space_id}_lookup"]
    values = await lookup_collection.find({"column": column_name}).to_list(None)
    return {"column": column_name, "values": [v["value"] for v in values]}

@app.delete("/spaces/{space_id}/files/{filename}/rows/{row_index}")
async def delete_row_from_space(space_id: str, filename: str, row_index: int, current_user: str = Depends(get_current_user)):
    owner = await check_space_permission(current_user, space_id, "edit")
    space_collection = db[f"{owner}_{space_id}"]
    file_doc = await space_collection.find_one({"_id": filename})
    if not file_doc:
        raise HTTPException(status_code=404, detail="File not found")
    
    data = file_doc["data"]
    if row_index < 0 or row_index >= len(data):
        raise HTTPException(status_code=400, detail="Invalid row index")
    
    data.pop(row_index)
    await space_collection.update_one(
        {"_id": filename},
        {"$set": {"data": data, "metadata.rows": len(data)}}
    )
    return {"message": "Row deleted"}

@app.delete("/spaces/{space_id}/files/{filename}")
async def delete_space_file(space_id: str, filename: str, current_user: str = Depends(get_current_user)):
    owner = await check_space_permission(current_user, space_id, "edit")
    space_collection = db[f"{owner}_{space_id}"]
    result = await space_collection.delete_one({"_id": filename})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="File not found")
    return {"message": "File deleted"}

@app.put("/spaces/{space_id}/files/{filename}/columns/{column_name}/navigable")
async def update_column_navigable(space_id: str, filename: str, column_name: str, nav: NavigableUpdate, current_user: str = Depends(get_current_user)):
    owner = await check_space_permission(current_user, space_id, "edit")
    space_collection = db[f"{owner}_{space_id}"]
    result = await space_collection.update_one(
        {"_id": filename, "metadata.columns.name": column_name},
        {"$set": {"metadata.columns.$.navigable": nav.navigable}}
    )
    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="File or column not found")
    return {"message": "Navigable updated"}

@app.get("/files")
async def list_files(current_user: str = Depends(get_current_user)):
    user_collection = db[current_user]
    files = await user_collection.find({}, {"data": 0}).to_list(None)
    
    # Build column to files mapping
    column_files = {}
    for file in files:
        if file.get("metadata") and file["metadata"].get("columns"):
            for col in file["metadata"]["columns"]:
                col_name = col["name"]
                if col_name not in column_files:
                    column_files[col_name] = []
                column_files[col_name].append(file["_id"])
    
    # Add related_files to each column
    for file in files:
        if file.get("metadata") and file["metadata"].get("columns"):
            for col in file["metadata"]["columns"]:
                col_name = col["name"]
                related = [f for f in column_files.get(col_name, []) if f != file["_id"]]
                col["related_files"] = related
        file["filename"] = file.pop("_id")
    
    return {"files": files}

@app.get("/files/{filename}")
async def get_file_data(filename: str, current_user: str = Depends(get_current_user)):
    user_collection = db[current_user]
    file_doc = await user_collection.find_one({"_id": filename})
    if not file_doc:
        raise HTTPException(status_code=404, detail="File not found")
    
    # Build column to files mapping for foreign key detection
    all_files = await user_collection.find({}, {"metadata.columns": 1}).to_list(None)
    column_files = {}
    for f in all_files:
        if f.get("metadata") and f["metadata"].get("columns"):
            for col in f["metadata"]["columns"]:
                col_name = col["name"]
                if col_name not in column_files:
                    column_files[col_name] = []
                column_files[col_name].append(f["_id"])
    
    # Add related_files and navigable to each column
    if file_doc.get("metadata") and file_doc["metadata"].get("columns"):
        for col in file_doc["metadata"]["columns"]:
            col_name = col["name"]
            related = [f for f in column_files.get(col_name, []) if f != filename]
            col["related_files"] = related
            col["navigable"] = col.get("navigable", len(related) > 0)
    
    return {"filename": filename, "metadata": file_doc["metadata"], "data": file_doc["data"]}

@app.post("/files/{filename}/rows")
async def add_row(filename: str, row: RowData, current_user: str = Depends(get_current_user)):
    user_collection = db[current_user]
    result = await user_collection.update_one(
        {"_id": filename},
        {"$push": {"data": row.data}, "$inc": {"metadata.rows": 1}}
    )
    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="File not found")
    return {"message": "Row added"}

@app.put("/files/{filename}/rows/{row_index}")
async def update_row(filename: str, row_index: int, row: RowData, current_user: str = Depends(get_current_user)):
    user_collection = db[current_user]
    
    # Get current file data
    file_doc = await user_collection.find_one({"_id": filename})
    if not file_doc:
        raise HTTPException(status_code=404, detail="File not found")
    
    old_data = file_doc["data"][row_index]
    
    # Update current file
    result = await user_collection.update_one(
        {"_id": filename},
        {"$set": {f"data.{row_index}": row.data}}
    )
    
    # Update linked columns in related files
    if file_doc.get("metadata") and file_doc["metadata"].get("columns"):
        for col in file_doc["metadata"]["columns"]:
            col_name = col["name"]
            if col.get("related_files") and len(col.get("related_files", [])) > 0:
                old_value = old_data.get(col_name)
                new_value = row.data.get(col_name)
                
                if old_value != new_value:
                    # Update all related files
                    for related_file in col.get("related_files", []):
                        related_doc = await user_collection.find_one({"_id": related_file})
                        if related_doc and related_doc.get("data"):
                            updated_data = []
                            for row_data in related_doc["data"]:
                                if row_data.get(col_name) == old_value:
                                    row_data[col_name] = new_value
                                updated_data.append(row_data)
                            await user_collection.update_one(
                                {"_id": related_file},
                                {"$set": {"data": updated_data}}
                            )
    
    return {"message": "Row updated"}

@app.delete("/files/{filename}/rows/{row_index}")
async def delete_row(filename: str, row_index: int, current_user: str = Depends(get_current_user)):
    user_collection = db[current_user]
    file_doc = await user_collection.find_one({"_id": filename})
    if not file_doc:
        raise HTTPException(status_code=404, detail="File not found")
    
    data = file_doc["data"]
    if row_index < 0 or row_index >= len(data):
        raise HTTPException(status_code=400, detail="Invalid row index")
    
    data.pop(row_index)
    await user_collection.update_one(
        {"_id": filename},
        {"$set": {"data": data, "metadata.rows": len(data)}}
    )
    return {"message": "Row deleted"}

@app.post("/upload-excel")
async def upload_excel(file: UploadFile = File(...), current_user: str = Depends(get_current_user)):
    if not file.filename.endswith(('.xlsx', '.xls', '.csv')):
        raise HTTPException(status_code=400, detail="Only Excel and CSV files are allowed")
    
    contents = await file.read()
    
    if file.filename.endswith('.csv'):
        df = pd.read_csv(BytesIO(contents))
    else:
        df = pd.read_excel(BytesIO(contents))
    
    # Get all files in user collection to detect foreign keys
    user_collection = db[current_user]
    all_files = await user_collection.find({}, {"metadata.columns": 1}).to_list(None)
    all_columns = set()
    for f in all_files:
        if f.get("metadata") and f["metadata"].get("columns"):
            all_columns.update([c["name"] for c in f["metadata"]["columns"]])
    
    metadata = {
        "columns": [
            {
                "name": col,
                "dtype": str(df[col].dtype),
                "foreign_key": col in all_columns and col != file.filename.split('.')[0],
                "is_category": df[col].nunique() / len(df) < 0.5 and df[col].nunique() < 50 if len(df) > 0 else False
            }
            for col in df.columns
        ],
        "uploaded_at": datetime.utcnow(),
        "rows": len(df)
    }
    
    user_collection = db[current_user]
    
    await user_collection.update_one(
        {"_id": file.filename},
        {"$set": {"metadata": metadata, "data": df.to_dict('records')}},
        upsert=True
    )
    
    return {
        "message": "File uploaded successfully",
        "filename": file.filename,
        "rows": len(df),
        "metadata": metadata
    }

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="0.0.0.0", port=9000, reload=True)
