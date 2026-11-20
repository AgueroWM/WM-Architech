"""Planche de lecture du panorama. Les deux vues proviennent de la même station."""
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont

folder = Path(__file__).resolve().parents[2] / 'outputs/direction-parcours'
pano = np.asarray(Image.open(folder / 'sejour-360.jpg').convert('RGB'))

def perspective(width, height, azimuth, fov):
    # Projection rectilinéaire centrée sur l'horizon du rendu équirectangulaire.
    x = (np.arange(width) + .5 - width / 2) / (width / 2) * np.tan(np.radians(fov / 2))
    y = (height / 2 - np.arange(height) - .5) / (width / 2) * np.tan(np.radians(fov / 2))
    lon = np.arctan(x) + np.radians(azimuth)
    lat = np.arctan2(y[:, None], np.sqrt(1 + x*x))
    u = ((lon / (2*np.pi) + .5) * pano.shape[1] - .5) % pano.shape[1]
    v = np.clip((.5-lat / np.pi) * pano.shape[0] - .5, 0, pano.shape[0]-1)
    i,j = u.astype(int),v.astype(int)
    s,t = (u-i)[None,:,None],(v-j)[:,:,None]
    right = (i+1) % pano.shape[1]
    down = (j+1).clip(max=pano.shape[0]-1)
    top = (1-s)*pano[j,i] + s*pano[j,right]
    bottom = (1-s)*pano[down,i] + s*pano[down,right]
    return Image.fromarray(((1-t)*top + t*bottom).astype('uint8'))

paper, ink, muted = '#f7f4ec','#282e29','#545e55'
board = Image.new('RGB',(1520,880),paper)
d = ImageDraw.Draw(board)
fonts = Path('C:/Windows/Fonts')
def caption(x,y,string,size,font='arial.ttf',color=ink):
    d.text((x,y),string,font=ImageFont.truetype(str(fonts/font),size),fill=color,anchor='lt')

caption(48,38,'MAISON PATIO     /     ÉTUDE DE VISITE INTÉRIEURE',17,color=muted)
caption(47,83,'Depuis le séjour',57,'georgia.ttf')
caption(48,167,'Deux regards depuis le même point de vue, à hauteur d’une personne assise.',25)
board.paste(perspective(804,492,-35,84),(48,236))
board.paste(perspective(604,492,118,83),(868,236))
d.line((48,218,1472,218),fill='#b7b9ac',width=1)
caption(48,752,'Le regard vers le patio',29,'georgia.ttf')
caption(868,752,'En se retournant',29,'georgia.ttf')
caption(48,803,'Le plafond et le dallage prolongent la pièce jusqu’à la galerie.',20,color=muted)
caption(868,803,'La fenêtre en bandeau cadre le paysage depuis le salon.',19,color=muted)
board.save(folder/'deux-regards.jpg',quality=91,optimize=True)
