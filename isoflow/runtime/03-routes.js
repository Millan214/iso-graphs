/* ---------- rutas: cintas planas, giros a 90°, puentes, punta de flecha y destellos de flujo ---------- */
let routes = [], nBridges = 0, nRelax = 0, nUnrouted = 0;
function routeAll() {
  const r = Router.routeAll(NODES, edges);
  routes = r.routes; nBridges = r.nBridges; nRelax = r.nRelax; nUnrouted = r.unrouted.length;
}
const routeGroup = new T.Group(); scene.add(routeGroup);
const casingMat = new T.MeshBasicMaterial({ color: COL.bg, side: T.DoubleSide });
const flowT = { value: 0 };
const FLOW_VS = 'attribute float dist;varying float vD;void main(){vD=dist;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}';
const FLOW_FS = 'uniform vec3 color;uniform float t;uniform float amp;varying float vD;void main(){float k=fract((vD-t)/3.0);float p=smoothstep(0.0,0.42,k)*(1.0-smoothstep(0.42,0.47,k));gl_FragColor=vec4(color+(vec3(1.0)-color)*0.55*p*amp,1.0);}';
let oldMats = [];
function buildRoutes() {
  clearGroup(routeGroup); for (const m of oldMats) m.dispose(); oldMats = [];
  for (const r of routes) {
    const P = [], C = [], Dd = [], HW = .085, Y = .03, BH = .5, BL = .42, AL = .62, AW = .3; let D = 0;
    const cs = [r.pts[0]];
    for (let k = 1; k < r.pts.length - 1; k++) {
      const a = r.pts[k - 1], b = r.pts[k], c = r.pts[k + 1];
      const col = (a[0] === b[0] && b[0] === c[0]) || (a[1] === b[1] && b[1] === c[1]); if (!col) cs.push(b);
    }
    cs.push(r.pts[r.pts.length - 1]);
    const pts = cs.filter((p, k) => k === 0 || Math.hypot(p[0] - cs[k - 1][0], p[1] - cs[k - 1][1]) > 1e-6);
    r.poly = pts;
    const last = pts.length - 2;
    for (let k = 0; k <= last; k++) {
      const A = pts[k], B = pts[k + 1], L = Math.hypot(B[0] - A[0], B[1] - A[1]), ux = (B[0] - A[0]) / L, uz = (B[1] - A[1]) / L, wx = -uz * HW, wz = ux * HW;
      const s0 = k === 0 ? 0 : -HW, s1 = k === last ? L - AL * .6 : L + HW;
      const cen = r.bridges.filter(p => { const t = (p[0] - A[0]) * ux + (p[1] - A[1]) * uz; return t > 0 && t < L && Math.abs((p[0] - A[0]) * uz - (p[1] - A[1]) * ux) < 1e-6; })
        .map(p => (p[0] - A[0]) * ux + (p[1] - A[1]) * uz).sort((a, b) => a - b);
      const sm = [[s0, 0]];
      for (const c of cen) for (let t = 0; t <= 16; t++) { const f = t / 16; sm.push([c - BL + 2 * BL * f, BH * (1 - Math.cos(2 * Math.PI * f)) / 2]); }
      sm.push([s1, 0]);
      for (let t = 0; t < sm.length - 1; t++) {
        const [sa, ya] = sm[t], [sb, yb] = sm[t + 1]; if (sb <= sa) continue;
        const pa = [A[0] + ux * sa, A[1] + uz * sa], pb = [A[0] + ux * sb, A[1] + uz * sb];
        quad(P, [pa[0] - wx, Y + ya, pa[1] - wz], [pa[0] + wx, Y + ya, pa[1] + wz], [pb[0] + wx, Y + yb, pb[1] + wz], [pb[0] - wx, Y + yb, pb[1] - wz]);
        Dd.push(D + sa, D + sa, D + sb, D + sa, D + sb, D + sb);
        if (ya > 0 || yb > 0) {      // borde oscuro bajo el puente para separarlo de la línea que cruza
          const k2 = (HW + .07) / HW;
          quad(C, [pa[0] - wx * k2, Y + ya - .025, pa[1] - wz * k2], [pa[0] + wx * k2, Y + ya - .025, pa[1] + wz * k2], [pb[0] + wx * k2, Y + yb - .025, pb[1] + wz * k2], [pb[0] - wx * k2, Y + yb - .025, pb[1] - wz * k2]);
        }
      }
      if (k === last) {
        const tip = B, bx = B[0] - ux * AL, bz = B[1] - uz * AL, px = -uz * AW, pz = ux * AW, ya = Y + .004;
        P.push(tip[0], ya, tip[1], bx + px, ya, bz + pz, bx - px, ya, bz - pz); Dd.push(D + L, D + L - AL, D + L - AL);
      }
      D += L;
    }
    r.col = new T.Color(COL[Model.edgeTier(r.a, r.b, r.e)]); r.dim = r.col.clone().lerp(new T.Color(COL.bg), .78);
    r.mat = new T.ShaderMaterial({ uniforms: { color: { value: r.col.clone() }, amp: { value: 1 }, t: flowT }, vertexShader: FLOW_VS, fragmentShader: FLOW_FS, side: T.DoubleSide });
    oldMats.push(r.mat);
    const rm = quadsMesh(P, r.mat); rm.geometry.setAttribute('dist', new T.Float32BufferAttribute(Dd, 1));
    routeGroup.add(rm);
    if (C.length) routeGroup.add(quadsMesh(C, casingMat));
  }
}

/* asas de edición: extremos (anillo = automático, disco = anclado) y puntos de paso */
const handleGroup = new T.Group(); scene.add(handleGroup);
const hRing = new T.RingGeometry(.15, .26, 28), hDisk = new T.CircleGeometry(.26, 28), hBack = new T.CircleGeometry(.34, 28);
const hMat = new T.MeshBasicMaterial({ color: 0xf2f2f2, depthTest: false }), hBackMat = new T.MeshBasicMaterial({ color: COL.bg, depthTest: false });
function addHandle(x, z, geo, mat) {
  for (const [g, m, o] of [[hBack, hBackMat, 20], [geo, mat, 21]]) { const h = new T.Mesh(g, m); h.rotation.x = -Math.PI / 2; h.position.set(x, .08, z); h.renderOrder = o; handleGroup.add(h); }
}
let wpMats = [];
function showHandles(e) {
  for (const c of [...handleGroup.children]) handleGroup.remove(c);
  for (const m of wpMats) m.dispose(); wpMats = [];
  const r = e && routes.find(r => r.e === e); if (!r) { dirty = true; return; }
  const a = r.pts[0], b = r.pts[r.pts.length - 1];
  addHandle(a[0], a[1], e.sp ? hDisk : hRing, hMat);
  addHandle(b[0], b[1], e.tp ? hDisk : hRing, hMat);
  const wm = new T.MeshBasicMaterial({ color: r.col, depthTest: false }); wpMats.push(wm);
  for (const w of e.wps) addHandle(w[0], w[1], hDisk, wm);
  dirty = true;
}
