"""Pydantic request schemas for the voice-booking agent."""

from pydantic import BaseModel, Field


class VoiceBookingOption(BaseModel):
    """One allowed hospital, doctor, or time-slot option sent for disambiguation."""

    id: str = Field(min_length=1, max_length=100)
    label: str = Field(min_length=1, max_length=200)


class VoiceBookingInterpret(BaseModel):
    """Payload sent to POST /voice-booking/interpret when local parsing fails."""

    step: str = Field(pattern=r"^(hospital|doctor|date|slot)$")
    utterance: str = Field(min_length=1, max_length=200)
    options: list[VoiceBookingOption] = Field(default_factory=list, max_length=100)

