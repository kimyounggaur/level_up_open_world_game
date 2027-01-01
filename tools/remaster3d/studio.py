"""Add non-exported inspection cameras and an editable three-light studio to each source file.
blender --background -t 2 --python-exit-code 1 -P tools/remaster3d/studio.py -- ../masters ../renders
"""
import sys,bpy,json,hashlib
from pathlib import Path
from mathutils import Vector
root,render=map(Path,sys.argv[sys.argv.index('--')+1:])
for p in sorted(root.glob('*.blend')):
    key=p.stem
    spec=json.loads((render/(key+'.json')).read_text())
    assert hashlib.sha256((root/(key+'.glb')).read_bytes()).hexdigest()==spec['sha256']
    bpy.ops.wm.open_mainfile(filepath=str(p.resolve()),load_ui=False)
    bpy.context.preferences.filepaths.save_version=0
    scene=bpy.context.scene
    for image in bpy.data.images:
        if image.source=='FILE' and image.filepath and not image.packed_file:
            raise RuntimeError('unpacked file '+str(image.filepath))
    if scene.get('studio_revision')=='r001':continue
    scene['studio_revision']='r001'
    scene['glb_sha256']=spec['sha256']
    scene.render.engine='CYCLES'
    scene.cycles.samples=48
    scene.cycles.use_denoising=True
    scene.render.film_transparent=True
    scene.render.resolution_x=scene.render.resolution_y=4096
    scene.render.resolution_percentage=100
    scene.render.image_settings.file_format='PNG'
    scene.render.image_settings.color_mode='RGBA'
    scene.render.filepath='//'+key+'_inspection.png'
    studio=bpy.data.collections.new('Studio • inspection only')
    scene.collection.children.link(studio)
    x,y,z=spec['center']
    center=Vector((x,-z,y))
    span=Vector(spec['size']).length
    def place(name,data,direction):
        ob=bpy.data.objects.new(name,data)
        studio.objects.link(ob)
        ob.location=center+Vector(direction).normalized()*span*2.5
        ob.rotation_euler=(center-ob.location).to_track_quat('-Z','Y').to_euler()
        return ob
    for name,orientation in [('front',(0,-1,0)),('back',(0,1,0)),('left',(-1,0,0)),('right',(1,0,0)),('top',(0,0,1)),('game',(.06,-1,1.18)),('hero',(.59,-1,.32))]:
        c=bpy.data.cameras.new(name)
        c.type='ORTHO'
        c.ortho_scale=span*1.03
        c.clip_start=.001
        c.clip_end=max(100,span*10)
        scene.camera=place('Camera_'+name,c,orientation)
    for name,strength,direction,color in [('Key',125,(4,-4,8),(1,.89,.78)),('Rim',93,(-4,5,3),(.77,.92,1)),('Fill',55,(-3,-5,1),(.87,.92,1))]:
        light=bpy.data.lights.new(name,'AREA')
        light.energy=strength*span*span
        light.shape='DISK'
        light.size=span*1.45
        light.color=color
        place(name,light,direction)
    bpy.ops.wm.save_as_mainfile(filepath=str(p.resolve()),compress=True)
    bpy.ops.wm.open_mainfile(filepath=str(p.resolve()),load_ui=False)
    assert bpy.context.scene.camera and bpy.context.scene.get('glb_sha256')==spec['sha256']
    print('verified',key,flush=True)
