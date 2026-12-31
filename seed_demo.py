iimport os, json, base64
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from dotenv import load_dotenv
from supabase import create_client

load_dotenv()
SUPABASE_URL = os.getenv("SUPABASE_URL")
SUPABASE_KEY = os.getenv("SUPABASE_KEY")
supabase = create_client(SUPABASE_URL, SUPABASE_KEY)
# Fixed 32-byte demo key (same key your React frontend will use to decrypt)
DEMO_KEY = bytes.fromhex("0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef")

def encrypt_record(payload: dict):
    iv = os.urandom(12)
    aesgcm = AESGCM(DEMO_KEY)
    encrypted = aesgcm.encrypt(iv, json.dumps(payload).encode("utf-8"), None)
    return base64.b64encode(encrypted).decode(), base64.b64encode(iv).decode()

# 1. Reset old demo data so you can re-run this script before every pitch
supabase.table("encrypted_briefs").delete().neq("id", 0).execute()
supabase.table("cohort_aggregates").delete().neq("id", 0).execute()

# 2. Seed Weeks 1-3 healthy baseline for Aarav (3rd-year B.Tech student)
baseline_weeks = [
    {"week": 1, "pitch_hz": 44, "pause_sec": 0.4, "phq9": 2, "note": "Started DSA prep with friends, feeling good."},
    {"week": 2, "pitch_hz": 42, "pause_sec": 0.4, "phq9": 3, "note": "Lab submissions busy, but sleeping fine."},
    {"week": 3, "pitch_hz": 41, "pause_sec": 0.5, "phq9": 4, "note": "Mock interviews coming up, slightly tired."}
]

for item in baseline_weeks:
    cipher, iv = encrypt_record(item)
    supabase.table("encrypted_briefs").insert({
        "user_id": "aarav_btech_01",
        "week_number": item["week"],
        "ciphertext": cipher,
        "iv": iv
    }).execute()

# 3. Seed 26 anonymized student rows so cohort size exceeds k >= 25
cohort_rows = [
    {"cohort_id": "CSE_3RD_YEAR", "exhaustion_score": 74 if i % 3 == 0 else 45, "sleep_disruption": (i % 2 == 0)}
    for i in range(26)
]
supabase.table("cohort_aggregates").insert(cohort_rows).execute()

print("Demo seeded! Aarav's 3-week baseline and 26 cohort records are live.")