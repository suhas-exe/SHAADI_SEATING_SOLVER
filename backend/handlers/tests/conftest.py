import json

import boto3
import pytest
from moto import mock_aws

from handlers import common


@pytest.fixture
def aws(monkeypatch):
    monkeypatch.setenv("AWS_DEFAULT_REGION", "ap-southeast-2")
    monkeypatch.setenv("AWS_ACCESS_KEY_ID", "testing")
    monkeypatch.setenv("AWS_SECRET_ACCESS_KEY", "testing")
    monkeypatch.setenv("WEDDINGS_TABLE", "Weddings")
    monkeypatch.setenv("PLANS_TABLE", "Plans")
    monkeypatch.setenv("BUCKET", "shaadi-files")
    monkeypatch.setenv(
        "ALLOWED_ORIGIN", "https://main.example.amplifyapp.com,http://localhost:5173"
    )
    with mock_aws():
        ddb = boto3.client("dynamodb")
        ddb.create_table(
            TableName="Weddings",
            BillingMode="PAY_PER_REQUEST",
            AttributeDefinitions=[{"AttributeName": "weddingId", "AttributeType": "S"}],
            KeySchema=[{"AttributeName": "weddingId", "KeyType": "HASH"}],
        )
        ddb.create_table(
            TableName="Plans",
            BillingMode="PAY_PER_REQUEST",
            AttributeDefinitions=[
                {"AttributeName": "weddingId", "AttributeType": "S"},
                {"AttributeName": "version", "AttributeType": "N"},
            ],
            KeySchema=[
                {"AttributeName": "weddingId", "KeyType": "HASH"},
                {"AttributeName": "version", "KeyType": "RANGE"},
            ],
        )
        boto3.client("s3").create_bucket(
            Bucket="shaadi-files",
            CreateBucketConfiguration={"LocationConstraint": "ap-southeast-2"},
        )
        common.reset_clients()
        yield
        common.reset_clients()


def http(body=None, path=None, query=None, origin="https://main.example.amplifyapp.com"):
    """An API Gateway HTTP API proxy event (payload 2.0)."""
    return {
        "requestContext": {"http": {"method": "POST" if body is not None else "GET"}},
        "headers": {"origin": origin, "content-type": "application/json"},
        "body": json.dumps(body) if body is not None else None,
        "pathParameters": path or {},
        "queryStringParameters": query,
    }


def call(handler, event):
    res = handler(event, None)
    return res["statusCode"], json.loads(res["body"]), res["headers"]


def guest(gid, name, family, side="bride", age="adult", wheelchair="no", apart="", rsvp="yes"):
    return {
        "guest_id": gid,
        "name": name,
        "family_group": family,
        "side": side,
        "age_group": age,
        "wheelchair": wheelchair,
        "keep_apart_with": apart,
        "rsvp": rsvp,
    }
