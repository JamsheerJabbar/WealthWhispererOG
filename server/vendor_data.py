"""
Mock vendor search — stands in for real vendor/marketplace APIs (a car
listings site, a property portal, a business-marketplace) until those exist.
Reads src/data/vehicles.json, properties.json, businessPlans.json and turns a
free-text query + location into a small, price-sorted list of options, the
same shape the feasibility agent's search_asset_options tool calls into.

Every search returns results sorted priciest-first with a "scale" ordinal —
the agent steps down to a cheaper option either by picking further down the
same list, or by re-querying with a smaller/cheaper description.
"""

import json
import re
from pathlib import Path
from typing import Optional

_DATA_DIR = Path(__file__).parent.parent / "src" / "data"


def _load_json(filename: str) -> dict:
    with open(_DATA_DIR / filename, "r", encoding="utf-8") as f:
        return json.load(f)


# ── vehicles ──────────────────────────────────────────────────────────────

def _vehicles_data() -> dict:
    return _load_json("vehicles.json")


def search_vehicles(query: str, location: Optional[str] = None) -> list[dict]:
    data = _vehicles_data()
    vehicles = data["vehicles"]
    multiplier = data["cityMultiplier"].get(location, data["cityMultiplier"]["Other"]) if location else data["cityMultiplier"]["Other"]

    q = (query or "").lower()
    matched = [v for v in vehicles if v["make"].lower() in q or v["model"].lower() in q]
    if not matched:
        matched = [v for v in vehicles if v["category"].replace("-", " ") in q or v["category"] in q]
    if not matched:
        # generic category words a free-text query might use
        category_words = {
            "hatchback": ["hatchback-entry", "hatchback", "hatchback-premium"],
            "sedan": ["sedan", "luxury-sedan"],
            "suv": ["compact-suv", "mid-suv", "premium-suv", "luxury-suv"],
            "luxury": ["luxury-sedan", "luxury-suv"],
            "premium": ["hatchback-premium", "premium-suv"],
            "compact": ["hatchback", "compact-suv"],
            "budget": ["hatchback-entry", "hatchback"],
            "economy": ["hatchback-entry", "hatchback"],
        }
        for word, cats in category_words.items():
            if word in q:
                matched = [v for v in vehicles if v["category"] in cats]
                break
    generic = not matched
    if generic:
        # nothing narrowed it down — return one option per price tier so the
        # agent sees the full range, rather than truncating to the priciest
        # slice of an unfiltered list
        matched = list({v["scale"]: v for v in vehicles}.values())

    results = [
        {
            "id": v["id"],
            "name": f"{v['make']} {v['model']}",
            "category": v["category"],
            "scale": v["scale"],
            "price": round(v["exShowroomPrice"] * multiplier),
            "priceBasis": f"on-road, {location or 'unlisted city'}",
        }
        for v in matched
    ]
    results.sort(key=lambda r: r["price"], reverse=True)
    return results if generic else results[:6]


# ── properties ────────────────────────────────────────────────────────────

_TYPE_KEYWORDS = [
    (re.compile(r"\b4\s*bhk|villa|independent house\b", re.I), "4BHK / Villa"),
    (re.compile(r"\b3\s*bhk\b", re.I), "3BHK"),
    (re.compile(r"\b2\s*bhk\b", re.I), "2BHK"),
    (re.compile(r"\b1\s*bhk|studio\b", re.I), "1BHK"),
]


def _properties_data() -> dict:
    return _load_json("properties.json")


def _resolve_city(location: Optional[str], cities: list[dict]) -> dict:
    if location:
        for c in cities:
            if c["city"].lower() == location.lower() or location.lower() in c["city"].lower():
                return c
    return next(c for c in cities if c["city"] == "Other")


def search_properties(query: str, location: Optional[str] = None) -> list[dict]:
    data = _properties_data()
    city = _resolve_city(location, data["cities"])
    types = data["propertyTypes"]

    q = query or ""
    requested_type = next((label for pattern, label in _TYPE_KEYWORDS if pattern.search(q)), None)

    results = [
        {
            "id": f"prop-{city['city'].lower().replace(' ', '-')}-{t['type'].lower().replace(' ', '').replace('/', '')}",
            "name": f"{t['type']} in {city['city']}",
            "type": t["type"],
            "scale": t["scale"],
            "sizeSqft": t["typicalSizeSqft"],
            "price": round(city["pricePerSqft"] * t["typicalSizeSqft"]),
            "priceBasis": f"₹{city['pricePerSqft']}/sqft in {city['city']}",
        }
        for t in types
    ]
    results.sort(key=lambda r: r["price"], reverse=True)

    if requested_type:
        # requested size first, but keep the smaller ones visible for step-down
        results.sort(key=lambda r: (r["type"] != requested_type, -r["price"]))

    return results


# ── business plans ───────────────────────────────────────────────────────

def _business_plans_data() -> dict:
    return _load_json("businessPlans.json")


def search_business_plans(query: str) -> list[dict]:
    plans = _business_plans_data()["businessPlans"]
    q = (query or "").lower()

    matched = [p for p in plans if any(word in q for word in p["category"].lower().replace("/", " ").split())]
    if not matched:
        matched = plans

    results = [
        {
            "id": p["id"],
            "name": p["category"],
            "scale": p["scale"],
            "price": p["capitalRequired"],
            "priceBasis": "typical capital required",
        }
        for p in matched
    ]
    results.sort(key=lambda r: r["price"], reverse=True)
    return results[:6]


def search_asset_options(asset_type: str, query: str, location: Optional[str] = None) -> list[dict]:
    if asset_type == "vehicle":
        return search_vehicles(query, location)
    if asset_type == "property":
        return search_properties(query, location)
    if asset_type == "business":
        return search_business_plans(query)
    raise ValueError(f"unknown assetType {asset_type!r}")
