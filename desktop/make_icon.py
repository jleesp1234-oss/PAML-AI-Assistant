# Draws the app icon (a small cladogram with one foreground branch) → icon.png, icon.ico
from PIL import Image, ImageDraw
def draw(N):
    S=N*4; im=Image.new("RGBA",(S,S),(0,0,0,0)); d=ImageDraw.Draw(im)
    d.rounded_rectangle([0,0,S-1,S-1], radius=int(S*0.22), fill=(21,32,43,255))
    W=int(S*(0.08 if N>=48 else 0.105)); ink=(236,241,246,255); fg=(232,58,120,255)
    P=lambda x,y:(int(x*S),int(y*S))
    xr,xa,xt=0.22,0.45,0.72; y1,y2,y3=0.29,0.50,0.71; ya=(y1+y2)/2
    def ln(a,b,c): d.line([P(*a),P(*b)], fill=c, width=W)
    def cap(x,y,c): rr=W/2; cx,cy=P(x,y); d.ellipse([cx-rr,cy-rr,cx+rr,cy+rr], fill=c)
    ln((xr,ya),(xr,y3),ink); cap(xr,ya,ink); cap(xr,y3,ink)
    ln((xr,ya),(xa,ya),ink); ln((xr,y3),(xt,y3),ink)
    ln((xa,y1),(xa,y2),ink); cap(xa,y2,ink)
    ln((xa,y2),(xt,y2),ink); ln((xa,y1),(xt,y1),fg); cap(xa,y1,fg)
    rd=S*(0.068 if N>=48 else 0.085)
    for (y,c) in [(y1,fg),(y2,ink),(y3,ink)]:
        cx,cy=P(xt,y); d.ellipse([cx-rd,cy-rd,cx+rd,cy+rd], fill=c)
    return im.resize((N,N), Image.LANCZOS)
def write_ico(path, imgs):
    """ICO with 32-bit BMP images (classic, read everywhere) and a PNG image for 256 px."""
    import io, struct
    blobs=[]
    for im in imgs:
        n=im.width
        if n>=256:
            b=io.BytesIO(); im.save(b,"PNG"); blobs.append(b.getvalue()); continue
        px=im.convert("RGBA").tobytes("raw","BGRA")
        rows=[px[y*n*4:(y+1)*n*4] for y in range(n)][::-1]          # bottom-up
        mask_row=((n+31)//32)*4
        hdr=struct.pack("<IiiHHIIiiII",40,n,2*n,1,32,0,n*n*4+mask_row*n,0,0,0,0)
        blobs.append(hdr+b"".join(rows)+b"\0"*(mask_row*n))
    out=struct.pack("<HHH",0,1,len(imgs)); off=6+16*len(imgs)
    for im,b in zip(imgs,blobs):
        n=im.width; out+=struct.pack("<BBBBHHII",n%256,n%256,0,0,1,32,len(b),off); off+=len(b)
    open(path,"wb").write(out+b"".join(blobs))

def mac_icon(N):
    """macOS icon grid: the rounded square is 824/1024 of the canvas, centred, with a soft shadow below."""
    from PIL import ImageFilter
    c=Image.new("RGBA",(N,N),(0,0,0,0)); k=round(N*824/1024); o=(N-k)//2
    sh=Image.new("RGBA",(N,N),(0,0,0,0)); ImageDraw.Draw(sh).rounded_rectangle([o,o+N*0.012,o+k,o+k+N*0.012],radius=int(k*0.22),fill=(0,0,0,90))
    c.alpha_composite(sh.filter(ImageFilter.GaussianBlur(N*0.012))); c.alpha_composite(draw(k),(o,o)); return c
def write_icns(path):
    import io, struct
    parts=b""
    for typ,n in [(b"icp4",16),(b"icp5",32),(b"icp6",64),(b"ic07",128),(b"ic08",256),(b"ic09",512),(b"ic10",1024),(b"ic11",32),(b"ic12",64),(b"ic13",256),(b"ic14",512)]:
        b=io.BytesIO(); mac_icon(n).save(b,"PNG"); d=b.getvalue(); parts+=typ+struct.pack(">I",len(d)+8)+d
    open(path,"wb").write(b"icns"+struct.pack(">I",len(parts)+8)+parts)

if __name__=="__main__":
    draw(512).save("icon.png")
    sizes=[16,24,32,48,64,128,256]; imgs=[draw(n) for n in sizes]
    write_ico("icon.ico", imgs)
    write_icns("icon.icns")
    strip=Image.new("RGBA",(sum(sizes)+10*len(sizes),256),(255,255,255,255)); x=0
    for im in imgs: strip.paste(im,(x,0),im); x+=im.width+10
    import sys
    if len(sys.argv)>1: strip.save(sys.argv[1])
