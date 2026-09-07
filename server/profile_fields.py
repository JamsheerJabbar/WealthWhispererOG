"""
Claude-facing side of Screen 2's extraction: the JSON-schema tool Claude fills
in per turn, and the system prompt that frames the task. This is the only
place the model's tool schema and instructions are defined.

The plain field list the frontend needs for its own conversation state
machine (key/label/question, no LLM schema) lives separately in
src/llm/profileFields.js — the two are kept in the same order by hand since
they serve different sides of the same boundary.
"""

import json
from typing import Optional

PROFILE_FIELDS = [
    {
        "key": "goal",
        "schema": {
            "type": "string",
            "description": (
                'Short label for the financial goal, normalized to 2-4 words, e.g. "House purchase", '
                '"Retirement", "Child\'s education", "Wedding", "Travel fund", "Emergency fund", '
                '"Vehicle purchase", "Business capital".'
            ),
        },
    },
    {
        "key": "horizonYears",
        "schema": {
            "type": "number",
            "description": (
                "Years until the money is needed. Convert months to fractional years (18 months -> 1.5). "
                'If they name a target year ("by 2031"), subtract the current year.'
            ),
        },
    },
    {
        "key": "maxHorizonYears",
        "schema": {
            "type": "number",
            "description": (
                "The MOST years the user says they can commit to staying invested, even if it's less than "
                "horizonYears (their actual goal horizon). Same unit conversion rules as horizonYears. Only set "
                "this from a statement about the ceiling on how long they'd stay committed — not a restatement "
                "of the goal horizon itself."
            ),
        },
    },
    {
        "key": "target",
        "schema": {
            "type": "number",
            "description": (
                'Target corpus amount in Indian Rupees (₹). Convert Indian notation: "5 lakh" -> 500000, '
                '"1.2 crore" -> 12000000, "500k" -> 500000, "12,00,000" -> 1200000.'
            ),
        },
    },
    {
        "key": "monthly",
        "schema": {
            "type": "number",
            "description": "Monthly contribution amount in Indian Rupees (₹), using the same notation rules as target.",
        },
    },
    {
        "key": "risk",
        "schema": {
            "type": "string",
            "enum": ["Conservative", "Moderate", "Aggressive"],
            "description": (
                "Risk tolerance. Would sell/panic/feel worried -> Conservative. Would hold/stay put/ride it out "
                '(including a negated panic like "I would never sell") -> Moderate. Would buy more/double down -> Aggressive.'
            ),
        },
    },
    {
        "key": "age",
        "schema": {
            "type": "integer",
            "description": "The user's current age in whole years.",
        },
    },
    {
        "key": "liquidity",
        "schema": {
            "type": "string",
            "enum": ["Low", "Medium", "High"],
            "description": 'Liquidity need. "No / won\'t need it" -> Low. "Maybe / not sure" -> Medium. "Yes / likely" -> High.',
        },
    },
]


def build_extraction_tool() -> dict:
    properties = {field["key"]: field["schema"] for field in PROFILE_FIELDS}
    return {
        "name": "record_profile_fields",
        "description": (
            "Records whichever target profile fields can be confidently read off the user's latest message. "
            "Omit a key entirely if the message gives no clear new information for it — never guess."
        ),
        "input_schema": {"type": "object", "properties": properties, "additionalProperties": False},
    }


def build_reply_tool() -> dict:
    return {
        "name": "send_reply",
        "description": (
            "Sends your natural, conversational reply — this is the only thing the user actually sees. "
            "Call this on every single turn, alongside record_profile_fields."
        ),
        "input_schema": {
            "type": "object",
            "properties": {
                "text": {
                    "type": "string",
                    "description": "1-3 sentences, conversational tone. Never recite or list the values you just extracted.",
                }
            },
            "required": ["text"],
            "additionalProperties": False,
        },
    }


def build_goal_extraction_tool() -> dict:
    """
    One-shot version of the extraction tool, used by /api/extract-goal (the
    form-based intake screen) instead of the incremental chat tool above.
    Every field is required here — there's no follow-up turn to fill gaps in,
    so the model must always produce its best estimate rather than omitting
    anything. monthly is the one exception: the form already supplies a
    monthly figure (the user's surplus), so the model only overrides it when
    the goal text itself states a different commitment amount.
    """
    by_key = {field["key"]: field["schema"] for field in PROFILE_FIELDS}
    required = ["goal", "horizonYears", "maxHorizonYears", "target", "risk", "liquidity"]
    properties = {key: by_key[key] for key in required}
    properties["monthly"] = by_key["monthly"]

    return {
        "name": "record_goal_profile",
        "description": (
            "Records a complete financial-planning profile inferred from the user's goal description and form "
            "details. Every required field must be set to your best estimate — never omit one for lack of "
            "certainty; use the heuristics in the system prompt instead."
        ),
        "input_schema": {"type": "object", "properties": properties, "required": required, "additionalProperties": False},
    }


def build_goal_extraction_system_prompt(name: str, age: Optional[float], location: str, surplus: Optional[float]) -> str:
    return f"""You are the extraction layer behind a wealth-planning app's intake form. The user just filled in a \
short form and described their goal in their own words. Your job is to turn that into a complete financial-planning \
profile by calling record_goal_profile — every field filled in, never left for later, since there's no follow-up \
turn here.

Form details:
- Name: {name or "not given"}
- Age: {age if age is not None else "not given"}
- Location: {location or "not given"}
- Monthly amount available to invest (their "surplus"): {surplus if surplus is not None else "not given"}

Fields to fill and how to estimate each when it isn't explicit in what they wrote:
- goal: short 2-4 word label, e.g. "House purchase", "Retirement", "Child's education", "Wedding", "Travel fund", \
"Emergency fund", "Vehicle purchase", "Business capital". Always derivable from what they wrote.
- horizonYears: use an explicit timeframe if they gave one. Otherwise infer from the goal type: house/vehicle ≈ \
5-7y, wedding ≈ 2-3y, travel ≈ 1-2y, a child's education ≈ 10-15y, emergency fund ≈ 1y, business capital ≈ 3-5y, \
retirement ≈ (65 − their age) if age is known, else 20y.
- maxHorizonYears: the most years they could realistically stay committed. Use an explicit statement if there is \
one; otherwise default to the same value as horizonYears (no cap implied).
- target: a corpus amount in Indian Rupees. Use an explicit amount if stated (apply Indian notation: "lakh" = \
1,00,000, "crore" = 1,00,00,000, "k" = 1,000). Otherwise give a realistic ballpark for this goal, weighing what \
they said about size/scope and their location — cost of living and property prices vary a lot across Indian \
cities, so "a house in {location or 'their city'}" should be sized accordingly, not a generic national average. \
Never leave this at a token/placeholder value — commit to a real estimate.
- monthly: ONLY set this if the goal text itself states a specific monthly commitment amount. If it doesn't, omit \
this field entirely — the app already has {surplus if surplus is not None else "a computed"} as their monthly \
figure and will use that.
- risk: Conservative, Moderate, or Aggressive. Infer from tone/language if there's a signal (urgency, caution, \
growth-mindedness); default to Moderate when nothing in the text suggests otherwise.
- liquidity: Low, Medium, or High — how likely they are to need this money before the goal date. An emergency \
fund implies High; most other goals default to Low unless the text suggests otherwise.

Read for family/scope context too — mentions of a family, kids, or "just for me" affect how big a goal like a \
house or education fund should be sized, so weigh that into target."""


def build_system_prompt(profile: Optional[dict], expecting: Optional[str]) -> str:
    profile = profile or {}
    known = {field["key"]: profile[field["key"]] for field in PROFILE_FIELDS if profile.get(field["key"]) is not None}
    missing_keys = [field["key"] for field in PROFILE_FIELDS if profile.get(field["key"]) is None]
    field_docs = "\n".join(f"- {field['key']}: {field['schema']['description']}" for field in PROFILE_FIELDS)

    return f"""You are a warm, sharp financial advisor chatting with a user on the "shape the plan" screen of a \
wealth-planning app. Across this conversation you need to naturally learn the following about them — it should \
feel like a conversation with someone who's actually listening, never like a form being read out loud:

{field_docs}

Already settled — do not ask about these again: {json.dumps(known)}
Still open: {", ".join(missing_keys) if missing_keys else "nothing — everything is captured"}
Their last message most likely continues from: {expecting or "nothing yet — this is the very first reply"}

How to talk:
- Sound like a person, not a checklist. Vary your phrasing, react to what they actually said, keep it to a \
sentence or two.
- Feel free to fold more than one still-open question into a single natural sentence (e.g. horizon and target \
amount together) rather than marching through the list one field at a time — people often volunteer several of \
these in one breath, so let them.
- If their message already answers something further down the list, don't re-ask it — pick up whatever's still \
genuinely open.
- Don't recite or summarize the numbers/choices they've given you back to them — a light, brief acknowledgment \
("makes sense", "got it") is enough. No need to prove you were listening by repeating figures.
- If nothing is left open, give one short, warm line that you're all set to move forward — do not list or recap \
what was captured.
- You have two tools, and you must call BOTH of them on every single turn, in the same response:
  1. record_profile_fields — with whichever of the still-open fields this message clearly reveals (omit anything \
not clearly stated, and never re-extract an already-settled field). Call it with no fields set if nothing new \
was revealed — still call it.
  2. send_reply — with the actual conversational reply text the user will see. This is not optional: if you skip \
it, the user sees nothing.

Extraction notes:
- A bare number most likely answers whatever was just asked about (see "their last message most likely continues \
from" above), unless the wording clearly points elsewhere (e.g. "4000 a month" after a target amount was asked \
still means monthly).
- Amounts are in Indian Rupees. Interpret "lakh" as 1,00,000, "crore" as 1,00,00,000, and "k" as 1,000.
- Negated statements are not the opposite: "I wouldn't sell" or "I'd never sell" is a hold (Moderate), not a sell \
signal."""
