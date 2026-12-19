"""The interface between the runner and a game. Nothing outside an adapter may assume Melee.

A game is described by a plain dictionary. IDs are the internal IDs from that game's
catalog: fighters (character, level, team, handicap), stage, items, item_frequency,
stocks, minutes, team_attack, delay_frames and seed.
"""

from abc import ABC, abstractmethod


class GameFailed(RuntimeError):
    """The game did not finish. It can be played again."""


class GameAdapter(ABC):
    game_id: str

    @abstractmethod
    def launch(self):
        """Check the emulator and game image. Returns the build and image details to pin."""

    @abstractmethod
    def setup_match(self, settings, folder):
        """Start the emulator with these settings and return once the match has loaded."""

    @abstractmethod
    def wait_for_end(self):
        """Block until the match ends, close the emulator and return the recording's path."""

    @abstractmethod
    def extract_stats(self, recording):
        """Return normalized results, including winnerTeam (None if there was no winner)."""

    @abstractmethod
    def verify(self, recording, settings):
        """Compare the recording with the requested settings. Returns a list of mismatches."""

    @abstractmethod
    def close(self):
        """Stop the emulator if it is running. Safe to call at any time."""
