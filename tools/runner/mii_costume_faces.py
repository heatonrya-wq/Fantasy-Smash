"""Make the website's faces of the two named Mii builds that have none from the game: Cuphead and Doom Slayer.

Both come from Ultimate's own costume menu, as pictures on SmashWiki (addresses in docs/fighter-icon-sources.md): one of
the headgear and one of the outfit on a plain Mii. This cuts both out of the grey backdrop, puts the headgear on the
outfit at the size it has in the menu, frames it as the other Miis are and gives it the contrast of the battle portraits.

    python mii_costume_faces.py FOLDER     FOLDER holds the four pictures under the names below

Needs Pillow and numpy (this PC's own Python has them; the runner's has no Pillow).
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageEnhance, ImageFilter

FACES = Path(__file__).resolve().parents[2] / 'apps/web/public/faces/ultimate'
SIZE = 128
ZOOM = 2.1  # the headgear pictures are this much closer than the outfit pictures
# head: the outline of the headgear, traced roughly; the backdrop's colour finds the exact edge.
# neck: where the outfit's neck is in its picture, and where that point is in the headgear's picture.
# body: the outfit without the Mii's head. frame: left, top and size of the square, in the headgear picture.
LOOKS = {
    'cuphead-mii-gunner': dict(
        files=('SSBU_Cuphead_Hat.jpg', 'SSBU_Cuphead_Outfit.jpg'),
        head=[(180, 222), (178, 160), (150, 148), (120, 130), (85, 112), (75, 95), (76, 70), (85, 40), (100, 20), (122, 11), (150, 22), (215, 62),
              (270, 78), (285, 88), (288, 110), (288, 150), (291, 232), (340, 238), (400, 248), (460, 264), (520, 285), (560, 302), (578, 318), (581, 335),
              (578, 380), (570, 420), (555, 455), (530, 495), (500, 530), (470, 560), (430, 585), (380, 602), (330, 609), (280, 604), (230, 588),
              (180, 562), (130, 522), (95, 480), (72, 420), (62, 370), (62, 330), (70, 275), (85, 243), (110, 230), (150, 225)],
        neck=((240, 215), (285, 520)), body=[(40, 205), (450, 205), (450, 400), (40, 400)], frame=(18, -8, 650), light=1.0, slack=2, chin=500),
    'doom-slayer-mii-gunner': dict(
        files=('SSBU_Doom_Slayer_Helmet.jpg', 'SSBU_Doom_Slayer_Armor.jpg'),
        head=[(158, 380), (175, 340), (200, 308), (240, 280), (290, 258), (330, 249), (375, 252), (410, 268), (430, 288), (455, 310), (472, 340), (480, 375),
              (480, 420), (470, 460), (462, 510), (450, 550), (430, 580), (405, 605), (375, 620), (340, 618), (305, 608), (270, 582), (240, 560),
              (200, 540), (170, 518), (157, 490), (155, 430)],
        neck=((228, 215), (285, 545)), body=[(30, 150), (146, 150), (160, 195), (290, 195), (300, 150), (400, 150), (400, 420), (30, 420)],
        frame=(75, 196, 440), light=1.12, slack=7, chin=520),
}


def cut(picture, outline, slack=0, chin=None):
    """The part of the picture that isn't backdrop. The backdrop is one grey per row; within slack pixels of the outline that
    grey decides, inside it everything stays. Below chin the menu's red suit isn't kept either."""
    rgb = np.asarray(picture.convert('RGB')).astype(int)
    shape = Image.new('L', picture.size)
    ImageDraw.Draw(shape).polygon(outline, fill=255)
    if slack:
        wide, inner = shape.filter(ImageFilter.MaxFilter(2 * slack + 1)), shape.filter(ImageFilter.MinFilter(2 * slack + 1))
    else:
        wide, inner = shape, Image.new('L', picture.size)
    backdrop = np.median(np.concatenate([rgb[:, :12], rgb[:, -12:]], axis=1), axis=1)[:, None, :]
    other = np.abs(rgb - backdrop).max(axis=2) > (9 if slack else 5)
    if chin:
        other[chin:] &= (rgb[chin:, :, 0] - rgb[chin:, :, 1:].max(axis=2)) < 25
    other = Image.fromarray((other * 255).astype('uint8'))
    mask = ImageChops.lighter(inner, ImageChops.darker(wide, other)).filter(ImageFilter.MedianFilter(7))
    if not slack:  # white gloves are close to the backdrop: close the gaps in them
        mask = mask.filter(ImageFilter.MaxFilter(9)).filter(ImageFilter.MinFilter(9))
    mask = mask.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.8))
    result = picture.convert('RGBA')
    result.putalpha(mask)
    return result


def face(slug, folder):
    look = LOOKS[slug]
    head, outfit = (Image.open(folder / name) for name in look['files'])
    left, top, size = look['frame']
    canvas = Image.new('RGBA', (size, size))
    body = cut(outfit, look['body'])
    body = body.resize((round(body.width * ZOOM), round(body.height * ZOOM)), Image.LANCZOS)
    (x, y), (to_x, to_y) = look['neck']
    for part, at in ((body, (round(to_x - x * ZOOM), round(to_y - y * ZOOM))), (cut(head, look['head'], look['slack'], look['chin']), (0, 0))):
        layer = Image.new('RGBA', canvas.size)
        layer.paste(part, (at[0] - left, at[1] - top))
        canvas = Image.alpha_composite(canvas, layer)
    canvas = canvas.resize((SIZE, SIZE), Image.LANCZOS)
    alpha, color = canvas.getchannel('A'), canvas.convert('RGB')
    color = ImageEnhance.Brightness(color).enhance(look['light'])
    color = ImageEnhance.Color(ImageEnhance.Contrast(color).enhance(1.25)).enhance(1.25)
    color.putalpha(alpha)
    return color


if __name__ == '__main__':
    for name in LOOKS:
        face(name, Path(sys.argv[1])).save(FACES / f'{name}.png', optimize=True)
        print(name)
