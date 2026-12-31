import json

from src.auth import two_factor as tf

# Vetor da RFC 6238 (SHA-1), segredo "12345678901234567890".
RFC_SECRET = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ"


def test_matches_the_rfc_vectors():
    for when, code in ((59, "287082"), (1111111109, "081804"), (2000000000, "279037")):
        assert tf.code_at(RFC_SECRET, when // 30) == code


def test_accepts_one_step_of_clock_drift_and_never_twice():
    now = 1_111_111_109
    step = now // 30
    assert tf.matching_step(RFC_SECRET, "081804", None, now) == step
    assert tf.matching_step(RFC_SECRET, "081 804", None, now + 30) == step
    assert tf.matching_step(RFC_SECRET, "081804", None, now + 90) is None
    assert tf.matching_step(RFC_SECRET, "081804", step, now) is None


def test_recovery_codes_work_once_and_are_not_stored():
    codes, stored = tf.new_recovery_codes()
    assert len(set(codes)) == 10 and not any(c in stored for c in codes)
    left = tf.spend_recovery_code(stored, codes[3].lower().replace("-", " "))
    assert len(json.loads(left)) == 9
    assert tf.spend_recovery_code(left, codes[3]) is None
