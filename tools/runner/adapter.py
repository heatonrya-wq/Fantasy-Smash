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

    def follow(self, folder):
        """Yield where the game stands while it is being played, ending with "done": True. Only for showing it live, so it may yield nothing."""
        return iter(())

    @abstractmethod
    def wait_for_end(self):
        """Block until the match ends, close the emulator and return the recording's path."""

    def finished_recording(self, folder):
        """The recording of a match that ended in this folder, or None. Used after a crash, before the upload."""
        return None

    @abstractmethod
    def extract_stats(self, recording):
        """Return normalized results, including winnerTeam (None if there was no winner)."""

    @abstractmethod
    def verify(self, recording, settings):
        """Compare the recording with the requested settings. Returns a list of mismatches."""

    def played_song(self, recording, settings):
        """The game's own ID of the song it played, when settings asked for one and this game can tell. Otherwise None."""
        return None

    @abstractmethod
    def close(self):
        """Stop the emulator if it is running. Safe to call at any time."""


def build_adapter(args, worker=0):
    if args.game == 'melee':
        from melee_adapter import MeleeAdapter
        return MeleeAdapter(args.emulator, args.image, speed=args.speed, graphics=not args.no_graphics, worker=worker)
    import games
    return games.get(args.game).adapter(args.image, worker=worker)
