"""Write made-up models in GNM's file format, and the vertices Google's own gnm.shape code gives for them.

    python make.py path/to/GNM-checkout

GNM: https://github.com/google/GNM (Apache-2.0). It needs numpy, scipy, etils[enp,epath,array_types], jaxtyping,
immutabledict, typeguard, absl-py and opt-einsum. The shapes here are spheres with random smooth fields. They
hold no GNM model data.
"""
import json, sys
from pathlib import Path
import numpy as np
sys.path.insert(0, sys.argv[1])
from gnm.shape import gnm_numpy
from gnm.shape.conversion.openxr.openxr_to_pca import expression_basis_conversion as ebc
out=Path(__file__).parent; N=6
rng=np.random.default_rng(4)
XR="""
brow_lowerer_l brow_lowerer_r cheek_puff_l cheek_puff_r cheek_raiser_l cheek_raiser_r cheek_suck_l
cheek_suck_r chin_raiser_b chin_raiser_t dimpler_l dimpler_r eyes_closed_l eyes_closed_r eyes_look_down_l
eyes_look_down_r eyes_look_left_l eyes_look_left_r eyes_look_right_l eyes_look_right_r eyes_look_up_l
eyes_look_up_r inner_brow_raiser_l inner_brow_raiser_r jaw_drop jaw_sideways_left jaw_sideways_right
jaw_thrust lid_tightener_l lid_tightener_r lip_corner_depressor_l lip_corner_depressor_r lip_corner_puller_l
lip_corner_puller_r lip_funneler_lb lip_funneler_lt lip_funneler_rb lip_funneler_rt lip_pressor_l
lip_pressor_r lip_pucker_l lip_pucker_r lip_stretcher_l lip_stretcher_r lip_suck_lb lip_suck_lt lip_suck_rb
lip_suck_rt lip_tightener_l lip_tightener_r lips_toward lower_lip_depressor_l lower_lip_depressor_r mouth_left
mouth_right nose_wrinkler_l nose_wrinkler_r outer_brow_raiser_l outer_brow_raiser_r upper_lid_raiser_l
upper_lid_raiser_r upper_lip_raiser_l upper_lip_raiser_r tongue_out tongue_left tongue_right tongue_up
tongue_down
""".split()
assert len(XR)==68
ctr={'skin':(0,1.6,0),'left_eye':(.032,1.65,.07),'right_eye':(-.032,1.65,.07),'teeth':(0,1.57,.06),'tongue':(0,1.565,.05)}
def grid(c,r,n):
    # closed sphere patch, n x n grid with uv seam
    v=[];uv=[];q=[]
    for i in range(n+1):
        for j in range(n):
            a=np.pi*(i+.5)/(n+1);b=2*np.pi*j/n
            v.append((c[0]+r*np.sin(a)*np.sin(b),c[1]+r*np.cos(a),c[2]+r*np.sin(a)*np.cos(b)))
    for i in range(n):
        for j in range(n):
            k=(j+1)%n
            q.append((i*n+j,(i+1)*n+j,(i+1)*n+k,i*n+k)); u=[(j/n,1-i/n),(j/n,1-(i+1)/n),((j+1)/n,1-(i+1)/n),((j+1)/n,1-i/n)]
            uv.append(u)
    return np.array(v),np.array(q),np.array(uv)
def model(variant,body,exprs,names,ns,small=4):
    parts=[('skin',grid(ctr['skin'],.1,ns))]
    for s in ('left_eye','right_eye'):
        parts.append((s+'_in',grid(ctr[s],.011,small+2))); parts.append((s+'_ex',grid(ctr[s],.012,small)))
    parts+=[('upper',grid(ctr['teeth'],.01,small)),('lower',grid((0,1.55,.06),.01,small)),('tongue',grid(ctr['tongue'],.008,small))]
    if body: parts.append(('torso',grid((0,1.0,0),.4,body)))
    V=[];Q=[];U=[];lab=[];off=0
    for n,(v,q,u) in parts: V.append(v);Q.append(q+off);U.append(u);lab+= [n]*len(v);off+=len(v)
    V=np.concatenate(V).astype('f4');Q=np.concatenate(Q).astype('i4');U=np.concatenate(U).astype('f4');lab=np.array(lab)
    g={'skin':np.isin(lab,['skin','torso']),'left_eye':np.char.startswith(lab,'left_eye'),'right_eye':np.char.startswith(lab,'right_eye'),
       'eye_interiors':np.char.endswith(lab,'_in'),'eye_exteriors':np.char.endswith(lab,'_ex'),'upper_teeth_and_gums':lab=='upper','lower_teeth_and_gums':lab=='lower','tongue':lab=='tongue'}
    front=np.zeros(len(V),bool)
    for s in('left_eye','right_eye'): front|= (lab==s+'_in')&(V[:,2]>ctr[s][2]+.006)
    g['irises']=front; g['pupils']=g['irises']&(V[:,2]>.0795)
    if body: g['head']=lab!='torso'
    if body: J=['hips','spine_1','neck','head','left_eye','right_eye','left_arm','left_elbow']; P=[-1,0,1,2,3,3,1,6]
    else: J=['neck','head','left_eye','right_eye']; P=[-1,0,1,1]
    pos={'hips':(0,.9,0),'spine_1':(0,1.2,0),'neck':(0,1.45,0),'head':(0,1.55,.01),'left_eye':ctr['left_eye'],'right_eye':ctr['right_eye'],'left_arm':(.2,1.3,0),'left_elbow':(.4,1.1,0)}
    JP=np.array([pos[j] for j in J],'f4'); nj=len(J)
    W=np.zeros((nj,len(V)),'f4')
    for v in range(len(V)):
        l=lab[v]
        if 'eye' in l: W[J.index(l[:-3]),v]=1
        else:
            d=1/(np.linalg.norm(JP-V[v],axis=1)+.02)**2
            for k,j in enumerate(J):
                if j.endswith('eye'): d[k]=0
            keep=np.argsort(-d)[:4]; W[keep,v]=d[keep]/d[keep].sum()
    head=lab!='torso'; vi=np.arange(len(V))[head]
    E=np.zeros((len(names),len(V),3),'f4'); E[:,vi]=exprs(V[vi],lab[vi])
    idn=([f'skel_{i}' for i in range(4)] if body else [])+[f'x_{i}' for i in range(5)]
    B=np.zeros((len(idn),len(V),3),'f4')
    for i in range(len(idn)):
        f=rng.normal(size=(3,3))*6; B[i]=.004*np.sin(V@f+rng.normal(size=3))
    JB=(rng.normal(size=(len(idn),nj,3))*.004).astype('f4')
    tri=np.concatenate([Q[:,[0,1,2]],Q[:,[0,2,3]]]); tuv=np.concatenate([U[:,[0,1,2]],U[:,[0,2,3]]])
    o=np.linalg.qr(rng.normal(size=(nj,3,3)))[0]; o*=np.sign(np.linalg.det(o))[:,None,None]
    d=dict(version='4.0',variant=variant,template_vertex_positions=V,template_joint_positions=JP,vertex_identity_basis=B,joint_identity_basis=JB,
      expression_basis=E,identity_names=np.array(idn),joint_names=np.array(J),expression_names=np.array(names),joint_parent_indices=np.array(P,'i4'),skinning_weights=W,
      quads=Q,triangles=tri,quad_uvs=U,triangle_uvs=tuv,mesh_component_names=np.array(['m']),mirror_indices=np.arange(len(V),dtype='i4'),joint_regressor=np.zeros((nj,len(V)),'f4'),
      bone_aligned_template_joint_orientations=o.astype('f4'),rotation_frame='bone_aligned' if body else 'world_aligned',
      vertex_groups=np.array(list(g.values()),'f4'),vertex_group_names=np.array(list(g)))
    if body: d['skeletal_pca_mapping']=(np.eye(4)*.1+rng.normal(size=(4,4))*.02).astype('f4')
    np.savez_compressed(f'{out}/{variant}.npz',**d)
    return gnm_numpy.GNM.from_custom_file(f'{out}/{variant}.npz')
# A PCA-like basis (K smooth fields) and named shapes that lie almost in its span.
K=90
fr=rng.normal(size=(K,3,3))*25; ph=rng.normal(size=(K,3))
def pca(V,lab):
    e=.004*np.sin(np.einsum('kij,vj->kvi',fr,V-np.array(ctr['skin']))+ph[:,None]); e[:,np.char.find(lab.astype(str),'eye')>=0]=0; return e
mixm=rng.normal(size=(68,K))/np.sqrt(K)
def xr(V,lab): return np.einsum('sk,kvi->svi',mixm,pca(V,lab))
xh=model('openxr_head',0,xr,XR,N); hd=model('head',0,pca,[f'p_{i}' for i in range(K)],N); bd=model('body',4,pca,[f'p_{i}' for i in range(K)],N)
exp={}
r=lambda a:np.round(np.asarray(a,float),6).ravel().tolist()
for key,m in (('head',xh),('body',bd)):
    idn=rng.normal(size=m.identity_dim).astype('f4'); idn[:4]*=.3 if key=='body' else 1
    rot=(rng.normal(size=(m.num_joints,3))*.5).astype('f4')
    w=m.bone_aligned_to_world_aligned_rotations(rot) if key=='body' else rot
    s={'jaw_drop':.8,'lip_corner_puller_l':.6,'lip_funneler_lb':.5,'lip_funneler_lt':.5,'lip_funneler_rb':.5,'lip_funneler_rt':.5}
    v=np.zeros(68,'f4')
    for a,b in s.items(): v[XR.index(a)]=b
    if key=='body':
        M=ebc.conversion_matrix(ebc.get_masked_expression_basis(xh),ebc.get_masked_expression_basis(hd),1e-4); v=(M@v).astype('f4')
    t=np.array([.1,.2,-.3],'f4')
    exp[key]=dict(identity=r(idn),rotations=r(w),translation=r(t),rest=r(m(identity=idn)),posed=r(m(identity=idn,expression=v,rotations=rot,translation=t)))
json.dump(exp,open(f'{out}/expected.json','w'),separators=(',',':'))
