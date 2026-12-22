"""Project M 3.6+mf (projectm_files.py) in the same Dolphin as Brawl. The game underneath is Brawl, so the match setup, the
tracking and the settings check are the Brawl adapter's."""

from brawl_adapter import DOLPHIN, BrawlAdapter
from games import PROJECT_M
import projectm_files as files


class ProjectMAdapter(BrawlAdapter):
    game_id = 'project-m'
    game = PROJECT_M
    user = files.USER
    start_seconds = 240  # the first start also packs the SD card image

    def more_settings(self):
        return files.card_settings()

    def start_command(self):
        return ['-u', files.USER, '-e', files.prepare(self.image, DOLPHIN)]
