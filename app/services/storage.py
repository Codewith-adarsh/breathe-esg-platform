import os
from io import BytesIO
import boto3
from botocore.exceptions import ClientError
from app.core.config import settings

class StorageService:
    def __init__(self):
        self.use_s3 = settings.USE_S3
        self.bucket_name = settings.S3_BUCKET_NAME
        self.local_dir = settings.LOCAL_STORAGE_DIR
        
        if self.use_s3:
            self.s3_client = boto3.client(
                "s3",
                aws_access_key_id=settings.AWS_ACCESS_KEY_ID,
                aws_secret_access_key=settings.AWS_SECRET_ACCESS_KEY,
                region_name=settings.AWS_REGION
            )
        else:
            self.s3_client = None
            # Ensure local directory exists
            os.makedirs(self.local_dir, exist_ok=True)

    def generate_upload_url(self, s3_key: str, expires_in: int = 3600) -> str:
        """
        Generates a URL that a client can use to upload a file directly.
        In production (S3), this is an S3 pre-signed URL.
        In development (local), this points to our own API's upload route.
        """
        if self.use_s3:
            try:
                url = self.s3_client.generate_presigned_url(
                    ClientMethod="put_object",
                    Params={
                        "Bucket": self.bucket_name,
                        "Key": s3_key
                    },
                    ExpiresIn=expires_in
                )
                return url
            except ClientError as e:
                raise RuntimeError(f"Failed to generate pre-signed URL: {str(e)}")
        else:
            # Point to local mock upload route in FastAPI
            return f"http://localhost:8000/api/v1/ingestion/local-upload?s3_key={s3_key}"

    def download_file(self, s3_key: str) -> BytesIO:
        """
        Downloads a file and returns a BytesIO stream.
        """
        stream = BytesIO()
        if self.use_s3:
            try:
                self.s3_client.download_fileobj(self.bucket_name, s3_key, stream)
                stream.seek(0)
                return stream
            except ClientError as e:
                raise FileNotFoundError(f"File not found in S3: {s3_key} ({str(e)})")
        else:
            local_path = os.path.join(self.local_dir, s3_key)
            if not os.path.exists(local_path):
                raise FileNotFoundError(f"Local file not found: {local_path}")
            
            with open(local_path, "rb") as f:
                stream.write(f.read())
            stream.seek(0)
            return stream

    def save_file_locally(self, s3_key: str, data: bytes) -> str:
        """
        Saves file directly to local storage (used for development mock uploads).
        """
        if self.use_s3:
            raise NotImplementedError("Saves are done directly to S3 via pre-signed URL in S3 mode.")
        
        # Ensure subdirectories exist if s3_key contains folders
        local_path = os.path.join(self.local_dir, s3_key)
        os.makedirs(os.path.dirname(local_path), exist_ok=True)
        
        with open(local_path, "wb") as f:
            f.write(data)
        
        return local_path

storage_service = StorageService()
