"""Generate original, tileable normal and roughness maps for the city surfaces."""
from pathlib import Path
import numpy as np
from PIL import Image

ROOT=Path(__file__).resolve().parents[1]/'assets'/'textures'
N=512
rng=np.random.default_rng(20261225)
freq=np.fft.fftfreq(N)
fx,fy=np.meshgrid(freq,freq)

def noise(sx,sy=None):
    if sy is None: sy=sx
    source=rng.standard_normal((N,N))
    kernel=np.exp(-2*np.pi**2*(fx*fx*sx*sx+fy*fy*sy*sy))
    value=np.fft.ifft2(np.fft.fft2(source)*kernel).real
    return (value-value.mean())/max(value.std(),1e-8)

def save(name,height,rough,strength):
    dx=(np.roll(height,-1,axis=1)-np.roll(height,1,axis=1))*strength
    dy=(np.roll(height,-1,axis=0)-np.roll(height,1,axis=0))*strength
    # Images have their origin at the top; tangent-space Y points upward.
    normal=np.stack((-dx,dy,np.ones_like(dx)),axis=-1)
    normal/=np.linalg.norm(normal,axis=-1,keepdims=True)
    pixels=np.uint8(np.clip((normal*.5+.5)*255,0,255))
    Image.fromarray(pixels).save(ROOT/f'{name}_normal.png',optimize=True)
    Image.fromarray(np.uint8(np.clip(rough*255,0,255))).save(ROOT/f'{name}_rough.png',optimize=True)

aggregate=noise(.65)*.32+noise(1.7)*.32+noise(5)*.23+noise(19)*.13
aggregate+=np.maximum(0,noise(1.2)-1.0)*.20
save('asphalt_detail',aggregate,np.clip(.87+noise(2)*.035+noise(15)*.025,.66,.98),.75)
grass=noise(1.0,3.8)*.37+noise(2.2,9)*.34+noise(9)*.21+noise(35)*.08
save('grass_detail',grass,np.clip(.93+noise(3)*.025,.82,1),.85)
stone=noise(.7)*.19+noise(2.5)*.28+noise(8)*.30+noise(32)*.23
save('masonry_detail',stone,np.clip(.86+noise(3)*.035+noise(20)*.025,.7,.98),.55)
print('Generated six tileable surface maps in',ROOT)
