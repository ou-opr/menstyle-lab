// A garment is cut from shared measurements. Each outfit only mounts its visible layers.
import { memo, useEffect } from 'react'
import * as THREE from 'three'
import { RoundedBox } from '@react-three/drei'
import { getTexture, getNormalMap } from './textures'
import { jacketCut, lowerCut, loft, section, sleevePath, footCentre, bell, surface, tau } from './tailoring'

const { PI, sin, cos, abs } = Math
const sides = [-1, 1]
const rightAngle = PI / 2
const shade = (hex, value) => new THREE.Color(hex).multiplyScalar(value)
const point3 = (p) => new THREE.Vector3(...p)
const DS = THREE.DoubleSide
const stone = '#b7a089'
const lining = '#242529'
const brass = '#b99864'
const ivory = '#ebe6da'
const black = '#202127'

function Fabric({ hex, tex, rough = 0.84 }) {
  const scale = tex === 'leather' ? 2 : 3
  return (
    <meshStandardMaterial
      color={hex}
      side={DS}
      roughness={tex && tex !== 'leather' ? 0.89 : rough}
      envMapIntensity={0.24}
      map={tex ? getTexture(tex, scale, scale) : null}
      normalMap={tex ? getNormalMap(tex, scale, scale) : null}
      normalScale={[0.72, 0.72]}
      metalness={0}
    />
  )
}

function Piece({ geometry, hex, tex, rough, ...props }) {
  useEffect(() => () => geometry.dispose(), [geometry])
  return (
    <mesh geometry={geometry} castShadow receiveShadow {...props}>
      <Fabric hex={hex} tex={tex} rough={rough} />
    </mesh>
  )
}

function Bead({ p, size, hex, metal = false, rotation }) {
  return (
    <mesh position={p} scale={size} rotation={rotation} castShadow>
      <sphereGeometry args={[1, 20, 14]} />
      <meshStandardMaterial color={hex} roughness={metal ? 0.26 : 0.74} metalness={metal ? 0.67 : 0} />
    </mesh>
  )
}

function Cord({ points, r = 0.0016, hex, closed = false }) {
  const path = new THREE.CatmullRomCurve3(points.map(point3), closed)
  return (
    <mesh castShadow>
      <tubeGeometry args={[path, Math.max(12, points.length * 2), r, 6, closed]} />
      <meshStandardMaterial color={hex} roughness={0.73} />
    </mesh>
  )
}

const sample = (n, fn) => Array.from({ length: n }, (_, i) => fn(i / (n - 1)))
const around = (fn) => Array.from({ length: 64 }, (_, i) => fn((i * tau) / 64))

// Sculpted display head. The jaw, chin, cheek, eye socket and brow are part of the same surface.
const headRows = [
  [1.564, 0.003, 0.006, 0, 0.063],
  [1.571, 0.03, 0.033, 0, 0.056],
  [1.585, 0.049, 0.056, 0, 0.036],
  [1.61, 0.064, 0.076, 0, 0.014],
  [1.65, 0.074, 0.091, 0, 0.002],
  [1.682, 0.079, 0.098, 0, -0.005],
  [1.72, 0.078, 0.099, 0, -0.009],
  [1.755, 0.075, 0.09, 0, -0.011],
  [1.784, 0.061, 0.071, 0, -0.013],
  [1.803, 0.036, 0.045, 0, -0.014],
  [1.81, 0.001, 0.001, 0, -0.014],
]
const Head = memo(function Head({ hat }) {
  const face = loft(headRows, 88, 8, ([x, y, z], a) => {
    const nose = (0.016 * bell(y - 1.66, 0.032) + 0.011 * bell(y - 1.645, 0.009)) * bell(x, 0.011)
    const brow = 0.006 * bell(y - 1.699, 0.009) * bell(abs(x) - 0.028, 0.023)
    const cheek = 0.005 * bell(y - 1.65, 0.021) * bell(abs(x) - 0.04, 0.02)
    const socket = -0.009 * bell(y - 1.679, 0.012) * bell(abs(x) - 0.029, 0.02)
    const lip = (0.003 * bell(y - 1.62, 0.006) - 0.002 * bell(y - 1.615, 0.002)) * bell(x, 0.023)
    const lid = -0.003 * bell(y - 1.674 + 0.04 * abs(x), 0.0018) * bell(abs(x) - 0.03, 0.014)
    return [x, y, z + Math.max(0, cos(a)) * (nose + brow + cheek + socket + lip + lid)]
  })
  const hair = surface(
    (u, v) => {
      const a = u * tau
      const base =
        1.682 + 0.065 * cos(a) - 0.008 * cos(2 * a) + 0.009 * sin(3 * a) - 0.02 * bell(abs(a - PI) - 1.9, 0.127)
      const y = base + (1.81 - base) * sin(v * rightAngle)
      const [w, d, , z] = section(headRows, y)
      const wave =
        (0.008 + 0.008 * v + 0.0018 * sin(26 * a + v * 7) + 0.013 * Math.max(0, cos(a - 0.25)) * sin(v * PI)) *
        (1 - v ** 3)
      return [
        (w + wave) * sin(a) - 0.004 * v,
        y + 0.016 * v + 0.013 * sin(PI * v) * cos(a + 0.22),
        z + (d + wave) * cos(a),
      ]
    },
    96,
    25,
  )
  return (
    <group>
      <Piece
        geometry={loft([
          [1.397, 0.127, 0.097],
          [1.482, 0.086, 0.079],
          [1.523, 0.057, 0.058, 0, -0.01],
          [1.58, 0.05, 0.058, 0, -0.006],
          [1.646, 0.062, 0.07],
        ])}
        hex={stone}
      />
      <group rotation={[0, -0.055, 0]}>
        <Piece geometry={face} hex={stone} />
        {sides.map((s) => (
          <Bead key={s} p={[s * 0.077, 1.66, -0.006]} size={[0.012, 0.03, 0.017]} hex={stone} />
        ))}
        <Piece visible={!hat} geometry={hair} hex="#302b28" />
      </group>
    </group>
  )
})

function Hand({ side, wrist, watch, ring }) {
  return (
    <group position={[wrist * side, 0.889, 0.055]} scale={[side, 1, 1]}>
      <Piece
        hex={stone}
        geometry={loft([
          [-0.101, 0.01, 0.021, 0, 0.024],
          [-0.077, 0.019, 0.042, 0, 0.02],
          [-0.046, 0.023, 0.042, 0, 0.015],
          [-0.016, 0.025, 0.034, 0, 0.006],
          [0.027, 0.029, 0.035],
        ])}
      />
      {[0, 1, 2, 3].map((i) => {
        const len = [0.067, 0.078, 0.074, 0.057][i]
        const z = 0.049 - 0.018 * i
        return (
          <Piece
            key={i}
            hex={stone}
            geometry={loft(
              [
                [-0.078 - len, 0.002, 0.003, -0.015, z + 0.003],
                [-0.07 - len, 0.008, 0.008, -0.012, z + 0.002],
                [-0.08 - len * 0.42, 0.009, 0.009, 0, z],
                [-0.081, 0.011, 0.01, 0.003, z],
                [-0.067, 0.006, 0.008, 0.002, z],
              ],
              14,
              3,
            )}
          />
        )
      })}
      <Bead p={[-0.015, -0.064, 0.056]} size={[0.012, 0.037, 0.014]} hex={stone} rotation={[-0.35, 0, -0.28]} />
      {ring && (
        <mesh position={[0, -0.102, 0.013]} rotation={[rightAngle, 0, 0]}>
          <torusGeometry args={[0.01, 0.003, 8, 18]} />
          <Fabric hex={ring} rough={0.27} />
        </mesh>
      )}
      {watch && (
        <>
          <mesh position={[0, -0.016, 0.006]} scale={[0.82, 1, 1]}>
            <cylinderGeometry args={[0.037, 0.037, 0.023, 36]} />
            <Fabric hex={watch} rough={0.33} />
          </mesh>
          <Bead p={[0.029, -0.016, 0.012]} size={[0.006, 0.023, 0.023]} hex={watch} metal />
          <Bead p={[0.034, -0.016, 0.012]} size={[0.003, 0.018, 0.018]} hex={black} />
        </>
      )}
    </group>
  )
}

function Sleeve({ cut, side, short, hex, tex, type, wristwear }) {
  const { rows, wrist } = sleevePath(cut, side, short)
  const puffy = type === 'puffer'
  const geo = loft(rows, 38, 6, ([x, y, z], a) => {
    const fold = 0.004 * sin(y * 90 + sin(a) * 2) * (bell(y - 1.17, 0.056) + bell(y - 0.97, 0.053))
    const offset = fold + (puffy ? 0.012 * abs(sin(29 * (y - 0.88))) ** 0.6 * bell(y - 1.15, 0.22) : 0)
    return [x + offset * sin(a), y, z + offset * cos(a)]
  })
  const [y, w, d, x, z] = rows[0]
  return (
    <>
      <Piece geometry={geo} hex={hex} tex={tex} />
      <Piece
        geometry={loft([
          [y - 0.008, w + 0.002, d + 0.002, x, z],
          [y + 0.008, w + 0.002, d + 0.002, x, z],
          [y + (short ? 0.013 : 0.034), w + 0.004, d + 0.005, x - side * 0.002, z - 0.005],
        ])}
        hex={shade(hex, 0.85)}
        tex={tex}
      />
      <Bead p={[x, y - 0.006, z]} size={[w, 0.003, d]} hex={shade(hex, 0.55)} />
      {short && (
        <Piece
          geometry={loft([
            [0.87, 0.026, 0.032, side * wrist, 0.062],
            [0.935, 0.032, 0.038, side * wrist, 0.041],
            [1.055, 0.043, 0.051, side * (wrist - 0.009), 0.004],
            [1.115, 0.046, 0.054, side * (wrist - 0.017), -0.01],
            [1.17, 0.039, 0.043, side * (wrist - 0.022), -0.019],
            [1.242, 0.046, 0.052, side * (wrist - 0.032), -0.012],
            [1.27, 0.05, 0.052, side * (wrist - 0.035), -0.01],
          ])}
          hex={stone}
        />
      )}
      <Hand wrist={wrist} side={side} watch={side < 0 && wristwear.watch} ring={side > 0 && wristwear.ring} />
    </>
  )
}

// Front details use a lifted patch of the garment surface. This keeps the lapels and
// buttons attached when the profile, shirt fit or viewing angle changes.
function patch(cut, rows, lift = 0.004, side = 1) {
  return surface(
    (u, v) => {
      const q = v * (rows.length - 1)
      const a = rows[Math.floor(q)],
        b = rows[Math.ceil(q)]
      const line = a.map((value, i) => THREE.MathUtils.lerp(value, b[i], q % 1))
      return cut.point((line[1] + (line[2] - line[1]) * u) * side, line[0], lift)
    },
    18,
    (rows.length - 1) * 21,
    false,
  )
}

function JacketFront({ cut, type, hex, inner }) {
  const suit = ['blazer', 'trench', 'coat'].includes(type)
  const open = suit || ['overshirt', 'harrington'].includes(type)
  const start = suit ? 1.15 : cut.hem
  const gap = suit ? 0.014 : 0.28
  const front = [
    [start, -gap, gap],
    [1.29, -0.23, 0.23],
    [1.43, -0.32, 0.32],
    [1.474, -0.43, 0.43],
    [1.515, -0.81, 0.81],
  ]
  const lapel = [
    [start, gap, gap + 0.017],
    [1.29, 0.21, 0.465],
    [1.396, 0.29, 0.6],
    [1.408, 0.29, 0.48],
    [1.43, 0.3, 0.615],
    [1.474, 0.416, 0.61],
    [1.515, 0.77, 1.1],
  ]
  const center = sample(33, (t) => cut.point(0, cut.hem + t * (start - cut.hem), 0.003))
  const liningColor = inner?.hex || ivory
  return (
    <>
      {open && (
        <Piece
          geometry={patch(cut, front, 0.006)}
          hex={liningColor}
          tex={inner?.mesh === 'shirt' ? 'oxford' : 'cotton'}
        />
      )}
      {open &&
        sides.map((s) => (
          <group key={s}>
            <Piece geometry={patch(cut, lapel, 0.009, s)} hex={shade(hex, suit ? 1.2 : 0.91)} />
            {inner?.mesh === 'shirt' && (
              <Piece
                geometry={patch(
                  cut,
                  [
                    [1.402, 0.145, 0.16],
                    [1.462, 0.025, 0.36],
                    [1.514, 0.1, 0.7],
                  ],
                  0.014,
                  s,
                )}
                hex={shade(liningColor, 0.94)}
              />
            )}
          </group>
        ))}
      {suit && (
        <>
          <Cord points={center} hex={shade(hex, 0.54)} />
          {[1.136, 1.047].map((y) => (
            <Bead key={y} p={cut.point(0.042, y, 0.005)} size={[0.01, 0.01, 0.005]} hex={lining} />
          ))}
          {sides.map((s) => (
            <Piece
              key={s}
              geometry={patch(
                cut,
                [
                  [0.954, 0.52, 1.14],
                  [0.99, 0.53, 1.14],
                ],
                0.008,
                s,
              )}
              hex={shade(hex, 0.8)}
            />
          ))}
        </>
      )}
      {open &&
        !suit &&
        sample(6, (t) => cut.point(0.35, cut.hem + 0.066 + t * 0.48, 0.012)).map((p, i) => (
          <Bead key={i} p={p} size={[0.006, 0.006, 0.004]} hex={lining} />
        ))}
      {!open && (
        <Cord
          points={sample(34, (t) => cut.point(0, cut.hem + t * (1.51 - cut.hem), 0.005))}
          hex={shade(hex, 0.35)}
          r={0.0045}
        />
      )}
      {(type === 'trench' || type === 'coat') && (
        <>
          <Piece geometry={cut.panel(0, tau, 1.03, 1.076, 0.007, 64, 5)} hex={shade(hex, 0.9)} />
          <Piece
            geometry={patch(
              cut,
              [
                [1.03, -0.21, 0.17],
                [1.076, -0.21, 0.17],
              ],
              0.012,
            )}
            hex={shade(hex, 0.65)}
          />
        </>
      )}
      {type === 'overshirt' &&
        sides.map((s) => (
          <group key={s}>
            <Piece
              geometry={patch(
                cut,
                [
                  [1.232, 0.52, 0.9],
                  [1.26, 0.4, 1.02],
                  [1.365, 0.4, 1.02],
                ],
                0.012,
                s,
              )}
              hex={shade(hex, 0.91)}
            />
            <Piece
              geometry={patch(
                cut,
                [
                  [1.332, 0.39, 1.04],
                  [1.366, 0.39, 1.04],
                ],
                0.016,
                s,
              )}
              hex={shade(hex, 0.8)}
            />
          </group>
        ))}
    </>
  )
}

function Upper({ layer, inner, body, wristwear }) {
  const { mesh: type, hex, fit } = layer
  const cut = jacketCut(type, body, fit)
  const { point, hem, rib, outer } = cut
  const short = ['tee', 'tee-stripe', 'polo'].includes(type)
  const tex =
    { shirt: 'oxford', sweater: 'woolknit', coat: 'woolknit', hoodie: 'fleece', sweatshirt: 'fleece', polo: 'jersey' }[
      type
    ] || (outer ? 'twill' : 'cotton')
  const collar = type === 'polo' || type === 'shirt'
  const button = shade(hex, 0.68)
  return (
    <>
      <Piece geometry={cut.panel(0, tau)} hex={hex} tex={tex} />
      <Piece
        geometry={cut.panel(0, tau, hem, hem + (rib ? 0.039 : 0.012), 0.0025, 64, 6)}
        hex={shade(hex, rib ? 0.81 : 0.91)}
        tex={tex}
      />
      <Cord points={around((a) => point(a, 1.51, 0.002))} r={rib ? 0.011 : 0.007} closed hex={shade(hex, 0.87)} />
      {sides.map((s) => (
        <Sleeve key={s} cut={cut} side={s} short={short} tex={tex} hex={hex} type={type} wristwear={wristwear} />
      ))}
      {type === 'tee' && (
        <>
          <Piece
            geometry={patch(
              cut,
              [
                [1.215, -0.61, -0.37],
                [1.235, -0.72, -0.265],
                [1.319, -0.72, -0.265],
              ],
              0.0035,
            )}
            hex={shade(hex, 0.94)}
            tex={tex}
          />
          <Cord points={sample(14, (t) => point(-0.72 + 0.455 * t, 1.31, 0.004))} r={0.0014} hex={shade(hex, 0.76)} />
        </>
      )}
      {outer && <JacketFront cut={cut} type={type} hex={hex} inner={inner} />}
      {type === 'tee-stripe' &&
        sample(8, (t) => 1.001 + t * 0.358).map((y) => (
          <Piece key={y} geometry={cut.panel(0, tau, y, y + 0.016, 0.0024, 64, 4)} hex={lining} />
        ))}
      {collar && (
        <>
          <Piece
            geometry={patch(
              cut,
              [
                [type === 'shirt' ? hem : 1.331, -0.057, 0.057],
                [1.47, -0.057, 0.057],
              ],
              0.003,
            )}
            hex={shade(hex, 0.93)}
          />
          {sample(type === 'shirt' ? 7 : 2, (t) => point(0, 1.425 - t * (type === 'shirt' ? 0.5 : 0.069), 0.007)).map(
            (p, i) => (
              <Bead key={i} p={p} size={[0.005, 0.005, 0.003]} hex={button} />
            ),
          )}
          {sides.map((s) => (
            <Piece
              key={s}
              geometry={patch(
                cut,
                [
                  [1.394, 0.32, 0.35],
                  [1.47, 0.025, 0.593],
                  [1.515, 0.03, 1.35],
                ],
                0.007,
                s,
              )}
              hex={shade(hex, 0.86)}
            />
          ))}
        </>
      )}
      {type === 'hoodie' && (
        <>
          <Bead p={[0, 1.43, -0.136]} size={[0.151, 0.146, 0.094]} hex={shade(hex, 0.81)} />
          <Cord
            points={around((a) => [0.102 * sin(a), 1.507 - 0.046 * cos(a), 0.103 * cos(a)])}
            closed
            r={0.034}
            hex={hex}
          />
          {sides.map((s) => (
            <Cord
              key={s}
              points={sample(16, (t) => point(s * 0.205, 1.474 - t * 0.169, 0.008))}
              hex={ivory}
              r={0.003}
            />
          ))}
          <Piece
            geometry={patch(
              cut,
              [
                [0.98, -0.85, 0.85],
                [1.04, -0.85, 0.85],
                [1.12, -0.49, 0.49],
              ],
              0.005,
            )}
            hex={shade(hex, 0.88)}
          />
        </>
      )}
      {['bomber', 'puffer', 'harrington'].includes(type) && (
        <Piece
          geometry={loft([
            [1.48, 0.105, 0.113],
            [1.511, 0.089, 0.092],
            [1.55, 0.085, 0.089],
            [1.552, 0.075, 0.075],
          ])}
          hex={hex}
          tex={tex}
        />
      )}
    </>
  )
}
function Lower({ item, body, socks, belt }) {
  const { hex, mesh, fit } = item
  const { pants, leg, hem } = lowerCut(mesh, fit, body)
  const shorts = mesh === 'shorts',
    cargo = mesh === 'pants-cargo'
  const tex = mesh === 'pants-denim' ? 'denim' : mesh === 'joggers' ? 'jersey' : cargo ? 'camo' : 'twill'
  const seam = shade(hex, 0.68)
  return (
    <>
      {sides.map((s) => {
        const centre = 0.115 * s
        return (
          <group key={s}>
            <Piece geometry={pants(s)} hex={cargo && !item.id.startsWith('u-') ? ivory : hex} tex={tex} />
            <Cord points={sample(34, (t) => leg(s, 0.5, hem + t * (0.935 - hem), 0.001))} hex={seam} />
            <Piece
              geometry={surface((u, v) => leg(s, u, hem + v * (mesh === 'joggers' ? 0.041 : 0.013), 0.002), 44, 5)}
              hex={shade(hex, 0.85)}
              tex={tex}
            />
            <Cord points={sample(18, (t) => leg(s, 0.284 + t * 0.16, 0.952 - 0.107 * t, 0.003))} hex={seam} />
            <Cord
              points={sample(15, (t) => leg(s, 0.626 + t * 0.225, 0.87 - 0.008 * sin(t * PI), 0.003))}
              r={0.003}
              hex={seam}
            />
            {cargo && (
              <group position={[0.19 * s, 0.634, 0]} rotation={[0, s * 1.27, 0]}>
                <RoundedBox args={[0.123, 0.145, 0.031]} radius={0.009}>
                  <Fabric hex={hex} tex="twill" />
                </RoundedBox>
                <RoundedBox args={[0.129, 0.042, 0.016]} position={[0, 0.055, 0.017]} radius={0.006}>
                  <Fabric hex={seam} />
                </RoundedBox>
              </group>
            )}
            <group position={[0, 0, 0.032 * s]}>
              {shorts && (
                <Piece
                  hex={stone}
                  geometry={loft([
                    [0.06, 0.033, 0.037, centre, 0],
                    [0.122, 0.034, 0.046, centre, -0.004],
                    [0.2, 0.038, 0.049, centre, -0.012],
                    [0.335, 0.052, 0.069, s * 0.109, -0.008],
                    [0.413, 0.048, 0.057, s * 0.106, 0.013],
                    [0.47, 0.05, 0.058, s * 0.104, 0.027],
                    [0.514, 0.052, 0.059, s * 0.104, 0.023],
                    [0.575, 0.066, 0.071, s * 0.1, 0.016],
                  ])}
                />
              )}
              <Piece
                hex={socks || (shorts ? stone : shade(hex, 0.65))}
                geometry={loft([
                  [0.048, 0.038, 0.045, centre, 0],
                  [0.115, 0.038, 0.048, centre, -0.003],
                  [socks && shorts ? 0.24 : 0.13, 0.044, 0.055, centre, -0.01],
                ])}
                tex={socks ? 'jersey' : null}
              />
            </group>
          </group>
        )
      })}
      {belt && (
        <>
          <Piece
            geometry={loft([
              [0.949, 0.211, 0.15],
              [0.988, 0.211, 0.15],
            ])}
            hex={belt}
            tex="leather"
          />
          <RoundedBox position={[0, 0.969, 0.15]} args={[0.051, 0.039, 0.011]} radius={0.004}>
            <Fabric hex={brass} rough={0.32} />
          </RoundedBox>
        </>
      )}
    </>
  )
}

// Shoe sections are sampled heel to toe, with a curved toe box, instep, opening and tread.
function Shoe({ item, side }) {
  const { mesh, hex } = item
  const high = mesh === 'boot' || mesh === 'chelsea'
  const lace = !['chelsea', 'loafer'].includes(mesh)
  const sport = ['sneaker', 'runner', 'canvas'].includes(mesh)
  const sole = sport ? ivory : black
  const outsole = mesh === 'boot' ? 0.04 : sport ? 0.031 : 0.018
  const outline = [
    [-0.089, 0.009, 0.01],
    [-0.078, 0.034, 0.058],
    [-0.045, 0.049, 0.097],
    [0.01, 0.05, 0.105],
    [0.056, 0.05, 0.089],
    [0.1, 0.055, 0.058],
    [0.15, 0.053, 0.041],
    [0.189, 0.04, 0.031],
    [0.2, 0.006, 0.012],
  ]
  const build = (bottom) =>
    surface(
      (u, v) => {
        const z = -0.089 + v * 0.289,
          [w, d] = section(outline, z),
          a = (u - 0.5) * PI
        const base = outsole + Math.max(0, z - 0.13) ** 2 * 2
        const x = bottom ? (w + 0.003) * Math.sign(sin(tau * u)) * abs(sin(tau * u)) ** 0.28 : w * sin(a)
        const y = bottom
          ? base * (0.5 + 0.5 * Math.sign(cos(tau * u)) * abs(cos(tau * u)) ** 0.28)
          : base * 0.83 + d * Math.max(0, cos(a)) ** 0.61
        return [x, y, z]
      },
      32,
      38,
      bottom,
    )
  return (
    <group position={footCentre(side)} rotation={[0, side * 0.116, 0]}>
      <Piece geometry={build(true)} hex={sole} />
      <Piece
        geometry={build(false)}
        hex={hex}
        tex={mesh === 'canvas' ? 'twill' : 'leather'}
        rough={sport ? 0.79 : 0.54}
      />
      {high && (
        <Piece
          hex={hex}
          tex="leather"
          geometry={loft([
            [0.055, 0.046, 0.069, 0, -0.006],
            [0.11, 0.046, 0.054, 0, -0.008],
            [0.167, 0.042, 0.049, 0, -0.012],
            [0.17, 0.041, 0.045, 0, -0.012],
          ])}
        />
      )}
      {lace &&
        sample(high && mesh === 'boot' ? 7 : 4, (t) => 0.052 + 0.073 * t).map((z) => {
          const y = outsole * 0.83 + section(outline, z)[1]
          return (
            <Cord
              key={z}
              r={0.0021}
              hex={sport ? ivory : shade(hex, 0.57)}
              points={[
                [-0.031, y - 0.01, z],
                [0, y + 0.003, z],
                [0.031, y - 0.01, z],
              ]}
            />
          )
        })}
      {mesh === 'loafer' && (
        <Cord
          points={[
            [-0.048, 0.068, 0.071],
            [0, 0.105, 0.068],
            [0.048, 0.068, 0.071],
          ]}
          r={0.009}
          hex={shade(hex, 0.75)}
        />
      )}
      {mesh === 'runner' && (
        <Cord
          points={[
            [0.046 * side, 0.088, -0.03],
            [0.052 * side, 0.05, 0.032],
            [0.052 * side, 0.072, 0.089],
          ]}
          r={0.008}
          hex={ivory}
        />
      )}
    </group>
  )
}

function Accessories({ pieces, cut }) {
  const glasses = pieces.sunglasses || pieces.glasses
  return (
    <>
      {pieces.cap && (
        <group>
          <Piece
            hex={pieces.cap}
            tex="twill"
            geometry={loft([
              [1.718, 0.089, 0.111],
              [1.75, 0.09, 0.111],
              [1.807, 0.069, 0.083],
              [1.83, 0.004, 0.004],
            ])}
          />
          <Bead p={[0, 1.725, 0.117]} size={[0.09, 0.009, 0.071]} hex={pieces.cap} rotation={[0.105, 0, 0]} />
        </group>
      )}
      {pieces.beanie && (
        <group>
          <Piece
            hex={pieces.beanie}
            tex="woolknit"
            geometry={loft([
              [1.704, 0.092, 0.113],
              [1.758, 0.095, 0.117],
              [1.812, 0.082, 0.101],
              [1.855, 0.032, 0.04, 0, -0.032],
              [1.857, 0.001, 0.001, 0, -0.043],
            ])}
          />
          <Piece
            hex={shade(pieces.beanie, 0.79)}
            tex="woolknit"
            geometry={loft([
              [1.704, 0.095, 0.117],
              [1.742, 0.098, 0.121],
            ])}
          />
        </group>
      )}
      {glasses && (
        <group rotation={[0, -0.105, 0]}>
          {sides.map((s) => (
            <group key={s}>
              <mesh position={[s * 0.037, 1.676, 0.098]} scale={[1, 0.8, 1]}>
                <torusGeometry args={[0.031, 0.003, 8, 32]} />
                <Fabric hex={glasses} rough={0.4} />
              </mesh>
              {pieces.sunglasses && <Bead p={[s * 0.037, 1.676, 0.098]} size={[0.031, 0.025, 0.004]} hex={lining} />}
              <Cord
                points={[
                  [s * 0.067, 1.676, 0.097],
                  [s * 0.081, 1.683, 0.045],
                  [s * 0.081, 1.68, -0.026],
                ]}
                hex={glasses}
                r={0.0025}
              />
            </group>
          ))}
          <Cord
            points={[
              [-0.009, 1.68, 0.1],
              [0, 1.683, 0.105],
              [0.009, 1.68, 0.1],
            ]}
            hex={glasses}
            r={0.003}
          />
        </group>
      )}
      {pieces.necklace && (
        <>
          <Cord
            points={sample(31, (t) => cut.point((t - 0.5) * 1.75, 1.312 + 0.204 * (2 * t - 1) ** 2, 0.013))}
            hex={pieces.necklace}
            r={0.003}
          />
          <Bead p={cut.point(0, 1.305, 0.014)} size={[0.01, 0.015, 0.006]} hex={pieces.necklace} metal />
        </>
      )}
      {pieces.scarf && (
        <>
          <Cord
            points={around((a) => [0.102 * sin(a), 1.498 - 0.038 * cos(a), 0.108 * cos(a)])}
            closed
            hex={pieces.scarf}
            r={0.046}
          />
          <Piece
            geometry={patch(
              cut,
              [
                [1.166, -0.03, 0.47],
                [1.339, 0.02, 0.56],
                [1.477, -0.16, 0.5],
              ],
              0.016,
            )}
            hex={pieces.scarf}
            tex="woolknit"
          />
        </>
      )}
      {pieces.bag && (
        <>
          <Piece
            geometry={patch(
              cut,
              [
                [1.005, 0.84, 1.01],
                [1.38, -0.55, -0.39],
                [1.47, -1.28, -1.09],
              ],
              0.009,
            )}
            hex={pieces.bag}
          />
          <RoundedBox
            args={[0.194, 0.153, 0.078]}
            radius={0.026}
            position={[0.158, 1.012, 0.133]}
            rotation={[0, 0.32, 0.1]}
          >
            <Fabric hex={pieces.bag} tex="twill" />
          </RoundedBox>
          <Cord
            points={[
              [0.08, 1.056, 0.192],
              [0.15, 1.066, 0.18],
              [0.24, 1.071, 0.153],
            ]}
            r={0.004}
            hex={lining}
          />
        </>
      )}
      {pieces.tote && (
        <group position={[-cut.shoulder - 0.079, 0.42, 0.074]}>
          <RoundedBox args={[0.101, 0.31, 0.294]} radius={0.022}>
            <Fabric hex={pieces.tote} tex="twill" />
          </RoundedBox>
          {sides.map((s) => (
            <Cord
              key={s}
              r={0.009}
              hex={pieces.tote}
              points={[
                [s * 0.04, 0.15, -0.096],
                [s * 0.018, 0.342, -0.045],
                [s * 0.018, 0.342, 0.045],
                [s * 0.04, 0.15, 0.096],
              ]}
            />
          ))}
        </group>
      )}
    </>
  )
}

export const DressedFigure = memo(function DressedFigure({ top, outer, bottom, shoes, accs, body, fitPreview }) {
  const pieces = Object.fromEntries(accs.map((item) => [item.mesh, item.hex]))
  const selected = outer?.mesh && outer.mesh !== 'none' ? outer : top
  const layer = fitPreview ? { ...selected, fit: fitPreview } : selected
  const trousers = fitPreview ? { ...bottom, fit: fitPreview } : bottom
  const cut = jacketCut(layer.mesh, body, layer.fit)
  return (
    <>
      <Head hat={!!(pieces.cap || pieces.beanie)} />
      <Upper layer={layer} inner={top} body={body} wristwear={pieces} />
      <Lower item={trousers} body={body} socks={pieces.socks} belt={pieces.belt} />
      {sides.map((s) => (
        <Shoe key={s} item={shoes} side={s} />
      ))}
      <Accessories pieces={pieces} cut={cut} />
    </>
  )
})
