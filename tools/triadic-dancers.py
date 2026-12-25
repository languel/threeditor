#!/usr/bin/env python3
"""Make the bodies of the Triadic Ballet's dancers: demos/triadic-ballet/models/dancers.glb.

    python3 tools/triadic-dancers.py [--gnm ~/.cache/gnm/models/v4_0/gnm_body.npz] [--out demos/triadic-ballet/models/dancers.glb]

The shape of a scanned human, its skeleton and its weights come from GNM Body (https://github.com/google/GNM, Copyright
Google LLC, Apache-2.0). Changed here: two people are chosen from its range, made symmetrical, and dressed. Their legs and
trunk are smoothed as tights and a leotard would do it, and their feet are put into slippers. Needs numpy only; the page
needs none of this, only the .glb. That GNM Body suits this work, and how its identity numbers read, was learnt from iz.

In the file: a skinned mesh of a woman, a second set of positions for the man, and in extras what the page needs to know
about both (where the joints are, how twist is shared out, where eyes, lids and lips lie).
"""
import argparse, json, os, struct
import numpy as np

PEOPLE = dict(
    woman=dict(body_000=-2.0, body_001=.15, body_004=-.6, neck=.75, legs=1.1),
    man=dict(body_000=-1.3, body_001=-1.7, body_004=.2, neck=.35, legs=.9),
)

# Other faces for the same bodies: a throw of the dice within GNM's range of faces, and how far from the middle it goes.
FACES = {f'woman-{i}': ('woman', 30 + i, 1.) for i in range(2, 8)} | {f'man-{i}': ('man', 50 + i, 1.) for i in range(2, 8)}

smooth = lambda lo, hi, x: (lambda t: t * t * (3 - 2 * t))(np.clip((np.asarray(x, float) - lo) / (hi - lo), 0, 1))


def main():
    a = argparse.ArgumentParser()
    a.add_argument('--gnm', default='~/.cache/gnm/models/v4_0/gnm_body.npz'); a.add_argument('--out', default='demos/triadic-ballet/models/dancers.glb'); a = a.parse_args()
    z = np.load(os.path.expanduser(a.gnm)); b = {k: z[k] for k in z.files if k not in ('expression_basis', 'joint_regressor', 'triangle_uvs', 'quad_uvs')}
    groups = dict(zip(b['vertex_group_names'].tolist(), b['vertex_groups'] > .5)); names = b['identity_names'].tolist(); joints = b['joint_names'].tolist(); at = joints.index
    spread = dict(zip([n for n in names if n.startswith('skel')], np.linalg.norm(b['skeletal_pca_mapping'], axis=0))); mirror = b['mirror_indices']
    skin, eyes = groups['skin_exterior'], groups['eyes']; F = b['triangles'].astype(np.int64)
    weights = b['skinning_weights']; region = lambda *parts: sum(weights[at(p)] for p in parts)
    pairs = [(joints.index(n), joints.index(n.replace('left_', 'right_'))) for n in joints if n.startswith('left_')]

    edges = np.unique(np.sort(np.r_[F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]], 1), axis=0); edges = edges[(skin[edges]).all(1)]
    degree = np.maximum(np.bincount(edges.ravel(), minlength=len(skin)), 1)[:, None]
    def around(P):
        s = np.zeros_like(P)
        for i in range(3): s[:, i] = np.bincount(edges[:, 0], P[edges[:, 1], i], len(P)) + np.bincount(edges[:, 1], P[edges[:, 0], i], len(P))
        return s / degree
    def relax(P, amount, rounds):
        """Smooth where amount is more than 0, without shrinking (Taubin)."""
        for _ in range(rounds):
            for k in (.6, -.61): P = P + amount[:, None] * k * (around(P) - P)
        return P

    def person(body_000, body_001, body_004, neck, legs):
        w = np.zeros(len(names)); w[names.index('body_000')], w[names.index('body_001')], w[names.index('body_004')] = body_000, body_001, body_004
        for n, k in dict(skel_neck=neck, skel_head=neck * .5, skel_left_knee=legs, skel_right_knee=legs, skel_left_foot=legs, skel_right_foot=legs).items(): w[names.index(n)] = k * spread[n]
        V = b['template_vertex_positions'] + np.tensordot(w, b['vertex_identity_basis'], 1); J = b['template_joint_positions'] + np.tensordot(w, b['joint_identity_basis'], 1)
        V = (V + V[mirror] * [-1, 1, 1]) / 2
        for l, r in pairs: m = (J[l] + J[r] * [-1, 1, 1]) / 2; J[l], J[r] = m, m * [-1, 1, 1]
        for n in ('hips', 'spine_1', 'spine_2', 'spine_3', 'neck', 'head'): J[at(n), 0] = 0
        low = V[skin, 1].min(); V[:, 1] -= low; J[:, 1] -= low
        ankle, toe = J[at('left_foot')], J[at('left_toe_base')]
        # Tights take the edges off knees, shins and ankles; a leotard lies over the trunk like a second skin.
        leg = region('left_leg', 'right_leg', 'left_knee', 'right_knee', 'left_foot', 'right_foot', 'left_toe_base', 'right_toe_base')
        trunk = region('hips', 'spine_1', 'spine_2', 'spine_3') * smooth(J[at('neck'), 1] - .02, J[at('neck'), 1] - .09, V[:, 1])
        amount = np.where(skin, np.clip(leg + trunk * .9, 0, 1), 0)
        V = relax(V, amount, 40)
        # The slipper: the toes become one soft point, the sole lies flat.
        foot = np.where(skin, smooth(ankle[1] + .012, ankle[1] - .012, V[:, 1]) * smooth(.4, .8, region('left_foot', 'right_foot', 'left_toe_base', 'right_toe_base')), 0)
        for side in (1, -1):
            on = foot * (V[:, 0] * side > 0); i = np.where(on > 0)[0]; P = V[i].copy(); P[:, 0] *= side; k = on[i][:, None]
            along = toe - ankle; along[1] = 0; long = np.hypot(*along[[0, 2]]); d = along / long; across = np.array([d[2], 0, -d[0]]); rel = P - ankle; u, v = rel @ d, rel @ across; tip = u.max(); q = np.clip((u - long * .55) / (tip - long * .55), 0, 1)
            # Seen from above it runs to a small blunt end a little inside the middle, as a shoe to stand on the toes in; from the side it grows thin.
            mid = np.interp(u, [-.06, 0, long, tip], [0, 0, .004, .006]); half = np.interp(u, [-.07, -.02, long * .6, long, tip], [.024, .029, .033, .035, .031]) * np.sqrt(np.clip(1 - (q * .965) ** 5, 0, 1))
            now = np.array([np.abs(v[np.abs(u - t) < .009] - m).max() if (np.abs(u - t) < .009).any() else .03 for t, m in zip(u, mid)])
            v2 = mid + (v - mid) * np.clip(half / np.maximum(now, 1e-4), 0, 1 + .7 * q)
            top = np.interp(u, [-.06, long * .5, long, tip], [.09, .06, .037, .024]); y2 = np.where(P[:, 1] > top, top + (P[:, 1] - top) * .35, P[:, 1])
            Q = ankle + d * u[:, None] + across * v2[:, None]; Q[:, 1] = y2; Q[:, 0] *= side; P[:, 0] *= side; V[i] = P + (Q - P) * k
        V = relax(V, np.clip(foot, 0, 1), 60)
        flat = foot * smooth(.02, .004, V[:, 1]); V[:, 1] -= np.minimum(V[:, 1], .02) * flat * .85; V[:, 1] -= V[skin, 1].min()
        return V, J

    def landmarks(V, J):
        out = dict(height=float(V[skin, 1].max()), joints=dict(zip(joints, np.round(J, 5).tolist())))
        eye = J[at('left_eye')]; ball = V[groups['left_eye'] & groups['scleras']]; r = np.linalg.norm(ball - eye, axis=1).max()
        near = V[skin & (np.linalg.norm(V - eye, axis=1) < r + .0035)]; near = near[near[:, 2] > eye[2]]; angle = np.arctan2(near[:, 1] - eye[1], near[:, 0] - eye[0]); lid = []
        for t in np.linspace(-np.pi, np.pi, 40, endpoint=False):
            inside = near[np.abs(np.angle(np.exp(1j * (angle - t)))) < .12]
            if len(inside): d = np.linalg.norm(inside - eye, axis=1); lid.append(inside[np.argmin(np.hypot(inside[:, 0] - eye[0], inside[:, 1] - eye[1]))])
        out['eye'] = dict(centre=np.round(eye, 5).tolist(), radius=round(float(r), 5), lid=np.round(lid, 5).tolist())
        def edge(group, pick):
            P = V[groups[group] & skin]; P = P[P[:, 2] > P[:, 2].max() - .03]; w = P[:, 0].max(); xs = np.linspace(0, w * .995, 14)
            return [[round(float(x), 5), round(float(pick(P[np.abs(np.abs(P[:, 0]) - x) < .0022][:, 1])), 5)] for x in xs]
        out['lips'] = dict(top=edge('upper_lip', np.max), bottom=edge('lower_lip', np.min), meet=edge('upper_lip', np.min))
        nose = V[groups['nose_region']]; out['nose'] = np.round(nose[nose[:, 2].argmax()], 5).tolist(); brow = V[groups['left_brow_region']]; out['brow'] = np.round([brow.min(0), brow.mean(0), brow.max(0)], 5).tolist()
        return out

    made = {n: person(**k) for n, k in PEOPLE.items()}
    # A face changes between the hairline, the ears and the throat, so that every hood and hat still fits.
    faces = [i for i, n in enumerate(names) if n.startswith('face_')][:40]; faced = {}; moved = np.zeros(len(skin), bool)
    for name, (like, seed, strength) in FACES.items():
        V, J = made[like]; w = np.random.default_rng(seed).normal(size=len(faces)) * strength; D = np.tensordot(w, b['vertex_identity_basis'][faces], 1); D = (D + D[mirror] * [-1, 1, 1]) / 2; eye = J[at('left_eye')]
        mask = np.where(eyes, 1, region('head') * smooth(eye[2] - .075, eye[2] - .035, V[:, 2]) * smooth(eye[1] + .075, eye[1] + .045, V[:, 1]) * smooth(J[at('neck'), 1] + .02, J[at('neck'), 1] + .05, V[:, 1]))
        E = np.tensordot(w, b['joint_identity_basis'][faces], 1); J2 = J.copy()
        for l, r in pairs:
            if joints[l] == 'left_eye': m = (E[l] + E[r] * [-1, 1, 1]) / 2; J2[l] += m; J2[r] += m * [-1, 1, 1]
        D = D * mask[:, None]; faced[name] = (V + D, J2, D); moved |= np.abs(D).max(1) > 2e-5
    keep = skin | eyes; moved &= keep; new = np.cumsum(keep) - 1
    skins = F[skin[F].all(1)]; inner, outer = (F[(groups[g] & eyes)[F].all(1)] for g in ('eye_interiors', 'eye_exteriors'))
    rig = b['deformation_rig/skinning_weights'].T[keep]; order = np.argsort(-rig, 1, kind='stable')[:, :4]; w = np.take_along_axis(rig, order, 1); w /= w.sum(1, keepdims=True)
    w8 = np.floor(w * 255).astype(int); w8[:, 0] += 255 - w8.sum(1)

    chunks, views, accessors = [], [], []
    def store(array, kind, element=False, **more):
        data = array.tobytes(); data += b'\0' * (-len(data) % 4); views.append(dict(buffer=0, byteOffset=sum(map(len, chunks)), byteLength=len(data), target=34963 if element else 34962)); chunks.append(data)
        accessors.append(dict(bufferView=len(views) - 1, componentType={'f': 5126, 'h': 5122, 'H': 5123, 'B': 5121}[array.dtype.char], count=len(array), type=kind, **more)); return len(accessors) - 1
    P = {n: V[keep].astype('f') for n, (V, J) in made.items()}; box = lambda p: dict(min=p.min(0).tolist(), max=p.max(0).tolist())
    shape = dict(POSITION=store(P['woman'], 'VEC3', **box(P['woman'])), JOINTS_0=store(order.astype('B'), 'VEC4'), WEIGHTS_0=store(w8.astype('B'), 'VEC4', normalized=True))
    spots = store(new[moved].astype('H'), 'SCALAR'); step = 1e-6; looks = {n: dict(like=FACES[n][0], move=store(np.round(D[moved] / step).astype('h'), 'VEC3')) for n, (_, _, D) in faced.items()}
    d = P['man'] - P['woman']; man = [dict(POSITION=store(d, 'VEC3', **box(d)))]
    materials = [dict(name=n, pbrMetallicRoughness=dict(baseColorFactor=[*c, 1], metallicFactor=0, roughnessFactor=r)) for n, c, r in (('Skin', (.8, .75, .68), .6), ('Eye', (.8, .8, .78), .4), ('Cornea', (1, 1, 1), .05))]
    primitives = [dict(attributes=shape, indices=store(new[f].astype('H').ravel(), 'SCALAR', True), material=i, targets=man) for i, f in enumerate((skins, inner, outer))]
    # The skeleton: GNM's joints, and its helpers that share out the twist of a limb.
    control, driver, share = (b['deformation_rig/' + k] for k in ('control_joint_indices', 'twist_driver_indices', 'twist_fractions')); rig_names = b['deformation_rig/joint_names'].tolist(); J = made['woman'][1]; parents = b['joint_parent_indices']; n = len(joints)
    nodes = [dict(name=k, translation=(J[i] - (J[parents[i]] if parents[i] >= 0 else 0)).tolist()) for i, k in enumerate(joints)] + [dict(name=rig_names[i]) for i in range(n, len(rig_names))]
    for i in range(1, len(nodes)): nodes[int(parents[i]) if i < n else int(control[i])].setdefault('children', []).append(i)
    bind = np.tile(np.eye(4, dtype='f'), (len(nodes), 1, 1)); bind[:, 3, :3] = -J[control]
    views_of_bind = store(bind.reshape(-1, 16), 'MAT4'); views[-1].pop('target')
    extras = dict(people={k: landmarks(*v) for k, v in made.items()}, faces=dict(points=spots, step=step, people={n: dict(**looks[n], **landmarks(V, J)) for n, (V, J, _) in faced.items()}), twist=[[int(control[i]), int(driver[i]), round(float(share[i]), 4)] for i in range(len(nodes))])
    glb = dict(asset=dict(version='2.0', generator='threeditor tools/triadic-dancers.py', copyright='Body shape: GNM, Copyright Google LLC, Apache-2.0'), scene=0, scenes=[dict(nodes=[0, len(nodes)])], nodes=nodes + [dict(name='Dancer', mesh=0, skin=0)],
               meshes=[dict(name='Dancer', primitives=primitives, extras=dict(targetNames=['man']))], skins=[dict(joints=list(range(len(nodes))), inverseBindMatrices=views_of_bind, skeleton=0)], materials=materials, accessors=accessors, bufferViews=views, buffers=[dict(byteLength=sum(map(len, chunks)))], extras=extras)
    text = json.dumps(glb, separators=(',', ':')).encode(); text += b' ' * (-len(text) % 4); body = b''.join(chunks)
    os.makedirs(os.path.dirname(a.out), exist_ok=True)
    with open(a.out, 'wb') as f: f.write(struct.pack('<III', 0x46546C67, 2, 28 + len(text) + len(body)) + struct.pack('<II', len(text), 0x4E4F534A) + text + struct.pack('<II', len(body), 0x004E4942) + body)
    for k, (V, J) in made.items(): print(k, 'is %.3f m tall' % V[skin, 1].max())
    print(a.out, '%.2f MB, %d points, %d triangles' % (os.path.getsize(a.out) / 1e6, keep.sum(), len(skins) + len(inner) + len(outer)))


if __name__ == '__main__': main()
