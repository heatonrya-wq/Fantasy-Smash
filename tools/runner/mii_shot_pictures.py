"""Cut the ten costumed Mii fighters out of Nintendo's own full-body screenshots, on a transparent background.

The game has no full-body picture of a Mii in its costume, only the costume on a grey dummy. The screenshots are on
SmashWiki (addresses in docs/ultimate-pictures.md). Nothing is drawn: this only takes the background away. Six come from
the background-removal model ISNet (isnet-general-use.onnx, from the rembg project's releases); where that fails, an
outline traced by hand on a 1200x675 grid says roughly where the fighter is and OpenCV's GrabCut finds the edge.

    python mii_shot_pictures.py SHOTS MODEL OUT     SHOTS holds the screenshots under their SmashWiki names
    python ultimate_pictures.py GAMES --miis OUT    makes the website's files from them

Needs opencv-python-headless, onnxruntime and Pillow (no Python here has them all: use a venv).
"""
import sys
from pathlib import Path

import cv2
import numpy as np
import onnxruntime
from PIL import Image

SHOTS = {  # slug: (screenshot, the part of it to look at)
    'bomberman-mii-brawler': ('Bomberman Mii Costume SSBU.jpg', (370, 0, 840, 650)),
    'mii-swordfighter': ('MiiCostumeArthurSSBU.jpg', (280, 10, 870, 600)),
    'dante-mii-swordfighter': ('MiiCostumeDanteSSBU.jpg', (230, 0, 970, 650)),
    'doom-slayer-mii-gunner': ('MiiCostumeDoomSlayerSSBU.jpg', (390, 0, 930, 670)),
    'dragonborn-mii-swordfighter': ('MiiCostumeDragonbornSSBU.jpg', (230, 20, 880, 655)),
    'shantae-mii-brawler': ('MiiCostumeShantaeSSBU.jpg', (330, 40, 830, 665)),
    'cuphead-mii-gunner': ('SSBU Cuphead Costume.jpg', (650, 10, 1020, 665)),
    'mii-gunner': ('SSBU Mii Gunner X Costume.jpg', (280, 5, 850, 660)),
    'mii-brawler': ('SSBUKnucklesCostume.jpg', (330, 20, 880, 675)),
    'sans-mii-gunner': ('Sans Costume.jpg', (240, 5, 950, 665)),
}
# The outlines, one or more shapes to a fighter. A shape of three numbers is a circle: its middle and radius.
OUTLINES = {
    'bomberman-mii-brawler': [
        (444, 84, 57),
        [(462, 130), (478, 110), (498, 122), (490, 140)],
        [(428, 200), (432, 260), (450, 300), (490, 328), (560, 335), (620, 325), (670, 300), (692, 250), (692, 190), (675,
         145), (640, 115), (590, 102), (530, 108), (480, 130), (445, 165)],
        [(655, 300), (690, 285), (715, 268), (730, 300), (700, 318), (655, 318)],
        (759, 257, 52),
        [(550, 325), (690, 308), (712, 360), (714, 420), (690, 450), (650, 465), (600, 455), (565, 420), (552, 370)],
        [(535, 330), (556, 340), (545, 370), (520, 385), (505, 415), (470, 425), (465, 395), (490, 360)],
        (506, 464, 53),
        [(600, 450), (636, 460), (622, 510), (602, 545), (570, 558), (515, 545), (520, 522), (560, 515), (585, 490)],
        [(455, 585), (462, 555), (485, 538), (530, 543), (575, 570), (588, 600), (560, 615), (510, 622), (470, 610)],
        [(665, 450), (700, 442), (750, 466), (768, 495), (745, 535), (693, 538), (718, 500), (705, 480)],
        [(668, 590), (680, 555), (710, 535), (760, 528), (800, 550), (818, 585), (800, 598), (700, 600)],
    ],
    'mii-brawler': [
        [(605, 42), (665, 52), (710, 85), (735, 130), (748, 190), (748, 250), (738, 310), (715, 360), (690, 395), (680,
         402), (682, 430), (672, 465), (700, 485), (745, 532), (768, 533), (775, 565), (800, 570), (823, 580), (825, 605),
         (838, 612), (852, 645), (852, 672), (725, 672), (712, 655), (712, 625), (722, 590), (706, 580), (706, 565), (712,
         553), (690, 540), (645, 490), (610, 484), (560, 505), (525, 540), (518, 572), (528, 600), (526, 625), (440, 650),
         (370, 660), (354, 645), (357, 615), (388, 590), (395, 560), (430, 545), (462, 558), (460, 535), (480, 525), (510,
         485), (563, 455), (565, 425), (555, 400), (542, 418), (530, 405), (508, 408), (512, 395), (503, 382), (512, 358),
         (497, 340), (490, 362), (475, 330), (462, 290), (463, 220), (478, 150), (505, 85), (545, 52)],
    ],
    'sans-mii-gunner': [
        [(740, 25), (800, 22), (860, 55), (905, 110), (920, 160), (905, 220), (870, 270), (845, 305), (830, 322), (845,
         370), (835, 415), (852, 432), (867, 470), (860, 495), (835, 497), (822, 475), (808, 465), (795, 490), (775, 485),
         (780, 450), (768, 425), (785, 475), (780, 515), (750, 525), (720, 510), (695, 478), (640, 442), (630, 440), (603,
         478), (597, 462), (560, 548), (570, 555), (560, 580), (530, 622), (500, 645), (440, 650), (403, 635), (400, 595),
         (420, 555), (470, 538), (535, 440), (505, 420), (525, 380), (522, 370), (535, 330), (572, 290), (540, 293), (470,
         310), (400, 330), (345, 365), (315, 367), (303, 330), (315, 305), (328, 312), (390, 288), (395, 270), (430, 258),
         (400, 252), (362, 258), (355, 232), (325, 232), (270, 227), (268, 195), (290, 185), (340, 180), (380, 150), (430,
         138), (520, 138), (570, 150), (592, 170), (578, 187), (605, 190), (608, 212), (620, 210), (613, 170), (625, 95),
         (650, 55), (690, 35)],
    ],
    'shantae-mii-brawler': [
        [(527, 72), (528, 100), (570, 72), (632, 66), (620, 88), (660, 108), (690, 150), (685, 174), (640, 178), (628, 195),
         (650, 205), (660, 232), (645, 255), (635, 262), (690, 246), (685, 217), (715, 206), (735, 218), (765, 199), (796,
         214), (792, 240), (750, 246), (742, 268), (725, 287), (700, 277), (640, 305), (632, 318), (640, 330), (680, 333),
         (702, 362), (697, 385), (692, 402), (718, 402), (720, 414), (690, 420), (690, 490), (707, 530), (700, 575), (660,
         600), (646, 602), (646, 645), (610, 646), (603, 630), (615, 587), (590, 560), (582, 525), (620, 490), (622, 440),
         (600, 437), (547, 430), (541, 500), (487, 500), (480, 520), (455, 527), (410, 487), (395, 445), (398, 424), (430,
         465), (445, 472), (430, 430), (440, 412), (470, 400), (440, 393), (400, 358), (365, 300), (353, 230), (365, 170),
         (400, 122), (450, 104), (488, 110), (508, 122)],
    ],
    'mii-gunner': [
        [(690, 22), (740, 35), (790, 85), (815, 130), (828, 180), (820, 220), (795, 235), (760, 262), (738, 275), (765,
         308), (765, 340), (775, 322), (800, 320), (816, 340), (812, 365), (785, 395), (745, 420), (735, 425), (733, 435),
         (765, 480), (765, 500), (725, 560), (685, 592), (650, 610), (615, 632), (592, 620), (588, 570), (595, 525), (602,
         488), (620, 475), (565, 500), (560, 515), (490, 600), (430, 613), (345, 610), (322, 590), (330, 565), (405, 518),
         (400, 500), (430, 470), (555, 438), (612, 412), (618, 400), (638, 390), (640, 365), (632, 340), (640, 327), (615,
         322), (570, 312), (555, 340), (490, 358), (430, 353), (385, 332), (320, 313), (308, 295), (310, 245), (325, 238),
         (380, 232), (400, 218), (440, 216), (520, 235), (565, 260), (572, 274), (580, 272), (590, 255), (612, 248), (600,
         210), (580, 150), (580, 110), (600, 70), (640, 35)],
    ],
}
# Added to what the model found: the Dragonborn's sword.
ADDED = {
    'dragonborn-mii-swordfighter': [
        [(600, 375), (700, 335), (835, 315), (852, 322), (840, 335), (750, 352), (700, 372), (640, 392)],
    ],
}


def shapes(outline, size, scale, band):
    """The outline filled, and the same made band wider and narrower: the edge is somewhere between."""
    mask = np.zeros(size, 'uint8')
    for shape in outline:
        if isinstance(shape, tuple):
            cv2.circle(mask, (round(shape[0] * scale), round(shape[1] * scale)), round(shape[2] * scale), 1, -1)
        else:
            cv2.fillPoly(mask, [np.round(np.array(shape) * scale).astype('int32')], 1)
    reach = max(2, round(band * scale))
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * reach + 1, 2 * reach + 1))
    return mask, cv2.erode(mask, kernel), cv2.dilate(mask, kernel)


def grab(picture, outline, scale, band, known=None):
    mask, inside, outside = shapes(outline, picture.shape[:2], scale, band)
    guess = np.where(inside, cv2.GC_FGD, np.where(mask, cv2.GC_PR_FGD, np.where(outside, cv2.GC_PR_BGD, cv2.GC_BGD))).astype('uint8')
    if known is not None:
        guess[known] = cv2.GC_FGD
    cv2.grabCut(picture, guess, None, np.zeros((1, 65)), np.zeros((1, 65)), 4, cv2.GC_INIT_WITH_MASK)
    return np.isin(guess, (cv2.GC_FGD, cv2.GC_PR_FGD)).astype('uint8') * 255


def matte(session, picture, box):
    """The model's answer for the part of the picture in the box, without its haze."""
    left, top, right, bottom = box
    part = picture[top:bottom, left:right, ::-1]
    data = np.asarray(Image.fromarray(part).resize((1024, 1024), Image.LANCZOS)).astype('float32') / 255 - 0.5
    found = session.run(None, {session.get_inputs()[0].name: data.transpose(2, 0, 1)[None]})[0][0, 0]
    found = (found - found.min()) / (found.max() - found.min()) * 255
    found = np.asarray(Image.fromarray(found.astype('uint8')).resize((right - left, bottom - top), Image.LANCZOS)).astype('float32')
    alpha = np.zeros(picture.shape[:2], 'uint8')
    alpha[top:bottom, left:right] = np.clip((found - 115) / 100, 0, 1) * 255
    return alpha


def leftovers(slug, picture, scale):
    """Bits of stage beside three fighters, by a colour the fighter doesn't have there."""
    blue, green, red = (picture[..., i].astype(int) for i in range(3))
    y, x = np.mgrid[:picture.shape[0], :picture.shape[1]] / scale
    if slug == 'sans-mii-gunner':
        return (y < 530) & (red - green > 32) & (red > 150)
    if slug == 'mii-brawler':
        return ((red < 80) & (green > 150) & (blue < 90)) | ((green > 170) & (blue < 90) & (x > 640) & (x < 700) & (y < 340))
    if slug == 'shantae-mii-brawler':
        return (x > 636) & (y < 262) & (green - red > 25)
    return np.zeros(picture.shape[:2], bool)


def cut(slug, folder, session):
    name, box = SHOTS[slug]
    picture = cv2.imread(str(folder / name))
    scale = picture.shape[1] / 1200
    if slug in OUTLINES:
        alpha = cv2.medianBlur(grab(picture, OUTLINES[slug], scale, 7), 5)
    else:
        alpha = matte(session, picture, [round(v * scale) for v in box])
        if slug in ADDED:
            alpha = np.maximum(alpha, grab(picture, ADDED[slug], scale, 5, alpha > 200))
    alpha[leftovers(slug, picture, scale)] = 0
    _, pieces, stats, _ = cv2.connectedComponentsWithStats((alpha > 60).astype('uint8'))
    alpha[pieces != 1 + stats[1:, 4].argmax()] = 0  # the biggest piece is the fighter, the rest is specks
    if slug in OUTLINES:
        alpha = cv2.GaussianBlur(cv2.erode(alpha, np.ones((2, 2), 'uint8')), (0, 0), 0.8)
    return Image.fromarray(np.dstack([picture[..., ::-1], alpha]))


def main(shots, model, out):
    cv2.setNumThreads(2)
    options = onnxruntime.SessionOptions()
    options.intra_op_num_threads = 2
    session = onnxruntime.InferenceSession(model, options, providers=['CPUExecutionProvider'])
    for slug in SHOTS:
        cut(slug, Path(shots), session).save(Path(out) / f'{slug}.png')
        print(slug)


if __name__ == '__main__':
    main(*sys.argv[1:])
