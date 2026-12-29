"""Privacy-aware checklist state used by the camera-v1 staging UI."""
from dataclasses import dataclass, field
from datetime import datetime, timezone

STEPS = (
    ("home", "Show your home screen and relevant game and test-app icons."),
    ("about", "Open Settings → General → About. Compare registration locally."),
    ("usage", "Open Screen Time → See All App & Website Activity → Day. Show today and yesterday, including the CODM duration. Scroll slowly."),
    ("battery", "Open Battery usage for today or yesterday and the tournament interval."),
    ("profiles", "Show VPN and Device Management details you consent to share."),
    ("apps", "Pause capture before authentication. Resume only when relevant app labels are framed."),
    ("store", "Show the official Call of Duty Mobile App Store listing, then tap Open if ready."),
    ("basic", "Open Player Profile → Basic. Compare the registered UID locally."),
    ("history", "Show relevant match history, dates, mode and survival time."),
    ("flight", "Show TestFlight and previous tests if available. If Get appears, stop. Do not install anything."),
    ("shortcuts", "Inspect relevant Shortcuts without executing them."),
    ("files", "Search On My iPad for COD or Call of Duty. Do not open files."),
    ("summary", "Review checked, unclear and skipped steps, then submit for human review."),
)
LOCAL_ONLY = {"about", "basic"}
MAX_RETRIES = 2


def now():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


@dataclass
class CheckRun:
    consent: bool = False
    withdrawn: bool = False
    current: int = -1
    status: str = "created"
    steps: list = field(default_factory=list)
    capture: bool = False
    attempts: dict = field(default_factory=dict)

    def grant_consent(self):
        if self.withdrawn or self.status != "created":
            raise ValueError("consent is no longer available")
        self.consent = True
        self.status = "consent"

    def begin(self, index, consent):
        if not self.consent or self.withdrawn or self.status not in {"consent", "step_complete", "complete", "needs_review", "incomplete", "retry", "skipped"}:
            raise ValueError("session is not ready for a step")
        expected = self.current if self.status == "retry" else self.current + 1
        if index != expected or not 0 <= index < len(STEPS):
            raise ValueError("steps must be completed in order")
        key = STEPS[index][0]
        if consent is not True:
            stamp = now()
            self.current = index
            self.steps.append({"key": key, "started": stamp, "ended": stamp,
                               "status": "incomplete", "confidence": "low", "observation": {}})
            self.status = "skipped"
            self.capture = False
            return {"key": key, "prompt": STEPS[index][1], "capture": False, "declined": True}
        self.current = index
        self.status = "step_active"
        self.capture = key not in LOCAL_ONLY and key != "summary"
        self.attempts[key] = self.attempts.get(key, 0) + 1
        self.steps.append({"key": key, "started": now(), "ended": None,
                           "status": "incomplete", "confidence": "low", "observation": {}})
        return {"key": key, "prompt": STEPS[index][1], "capture": self.capture}

    def finish(self, status, observation, confidence):
        if self.status != "step_active" or status not in {"complete", "needs_review", "incomplete", "retry", "skipped"}:
            raise ValueError("invalid step result")
        if confidence not in {"low", "medium", "high"} or type(observation) is not dict:
            raise ValueError("invalid observation")
        allowed = {"page", "comparison", "date_match", "mode", "duration_band", "reason"}
        if observation.keys() - allowed:
            raise ValueError("observation contains an unapproved field")
        if self.current >= 0 and STEPS[self.current][0] in LOCAL_ONLY:
            if observation.keys() - {"comparison"}:
                raise ValueError("local-only step accepts comparison status only")
            if observation.get("comparison") not in {"match", "mismatch", "unavailable", None}:
                raise ValueError("invalid local comparison status")
        step = self.steps[-1]
        step.update(ended=now(), status=status, confidence=confidence, observation=observation)
        self.capture = False
        if status == "retry":
            if self.attempts.get(step["key"], 0) >= MAX_RETRIES + 1:
                step["status"] = "incomplete"
                self.status = "skipped"
            else:
                self.status = "retry"
            return
        self.status = status

    def withdraw(self):
        self.capture = False
        self.withdrawn = True
        self.status = "ended"

    def submit(self):
        if self.withdrawn or self.current != len(STEPS) - 1 or self.status not in {"complete", "needs_review", "incomplete", "skipped"}:
            raise ValueError("check is not ready for review")
        self.status = "summary_pending_review"

    def review(self, decision):
        if self.status != "summary_pending_review" or decision not in {"reviewed", "needs_followup"}:
            raise ValueError("invalid admin decision")
        self.status = decision
