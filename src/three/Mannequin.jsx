import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useReducedMotion } from '../hooks/useMotion.js'
import { Canvas } from '@react-three/fiber'
import { useThree } from '@react-three/fiber'
import { OrbitControls, ContactShadows } from '@react-three/drei'
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { TOPS, OUTERS, BOTTOMS, SHOES, ACCS, byId } from '../data/catalog'
import { DressedFigure } from './garments'
import { bodyTransform, cameraTargetFor } from './bodyProfile'

function CameraRig({ transform, view }) {
  const { camera, size, invalidate } = useThree()
  const controls = useRef()
  const { angle, close, revision } = view
  useLayoutEffect(() => {
    const target = cameraTargetFor(transform, close ? 1.31 : 0.927)
    const span = (close ? 1.22 : 2.21) * transform.y
    const dist =
      Math.max(span, ((close ? 0.94 : 1.07) * size.height) / size.width) / (2 * Math.tan((camera.fov * Math.PI) / 360))
    camera.position.set(dist * Math.sin(angle), target[1] + 0.105 * transform.y, dist * Math.cos(angle))
    camera.lookAt(...target)
    if (controls.current) {
      controls.current.target.set(...target)
      controls.current.update()
    }
    invalidate()
  }, [transform, angle, close, revision, camera, invalidate, size.width, size.height])
  return (
    <OrbitControls
      ref={controls}
      makeDefault
      enableZoom={false}
      enablePan={false}
      enableDamping
      dampingFactor={0.12}
      minPolarAngle={1.06}
      maxPolarAngle={1.71}
      rotateSpeed={0.66}
      autoRotate={view.spinning}
      autoRotateSpeed={1.1}
    />
  )
}

export function Mannequin({ outfit, transform, fitPreview }) {
  const accs = useMemo(() => outfit.accs.map((id) => byId(ACCS, id)).filter(Boolean), [outfit])
  // Body scale changes at the shoulders and waist, so avoid scaling the head a second time.
  const scale = [0.5 + transform.width * 0.5, transform.y, 0.5 + transform.depth * 0.5]
  return (
    <group scale={scale}>
      <DressedFigure
        fitPreview={fitPreview}
        body={transform.body}
        top={byId(TOPS, outfit.top) || TOPS[0]}
        outer={byId(OUTERS, outfit.outer)}
        bottom={byId(BOTTOMS, outfit.bottom) || BOTTOMS[0]}
        shoes={byId(SHOES, outfit.shoes) || SHOES[0]}
        accs={accs}
      />
    </group>
  )
}

// demand 渲染循环下换装不会自动出帧：R3F 只在内部 state 真的变化或有人调 invalidate()
// 时才画一帧。这里显式在 outfit 变化后置脏阴影并请求一帧，否则用户换了上装却看不到变化。
function RedrawOnOutfit({ outfit, transform, fitPreview }) {
  const invalidate = useThree((state) => state.invalidate)
  const gl = useThree((state) => state.gl)
  useLayoutEffect(() => {
    if (gl) gl.shadowMap.needsUpdate = true
    invalidate()
  }, [gl, invalidate, outfit, transform, fitPreview])
  return null
}

// ============ 舞台 ============
// active：舞台是否在视口附近。滚出视口后切到 demand 渲染循环，一帧都不再画
// （修复前滚出视口后实测仍有 4.6 万次 draw call/秒，移动端持续发热耗电）。
// 『always』只在「看得见 + 正在自动旋转」时开启——那是唯一需要连续出帧的情形；
// 其余时候 demand 更省，换装/拖动/惯性阻尼都会各自 invalidate 出帧。
export function Studio({ outfit, autoRotate = false, profile, active = true, view, fitPreview }) {
  const [glLost, setGlLost] = useState(false)
  // 体型既驱动整体比例，也决定上衣与裤装的裁片。
  const transform = useMemo(() => bodyTransform(profile), [profile])
  // 卸载时的解绑函数：onCreated 里写入，避免监听器泄漏
  const unbindGlRef = useRef(null)
  const reducedMotion = useReducedMotion()
  const frameloop = active && autoRotate && !reducedMotion ? 'always' : 'demand'

  // WebGL 上下文丢失降级：丢失时给可见提示，恢复后自动隐藏
  const handleCreated = ({ gl, scene }) => {
    const canvas = gl.domElement
    gl.toneMappingExposure = 0.83
    // 静态阴影：光位与模型都不动，没必要每帧重画 1024² 阴影贴图。
    // 换装时由 <RedrawOnOutfit> 置 needsUpdate 再重算一次。
    gl.shadowMap.autoUpdate = false
    gl.shadowMap.needsUpdate = true
    const onLost = (event) => {
      event.preventDefault() // 阻止默认行为，允许浏览器后续恢复上下文
      setGlLost(true)
    }
    const onRestored = () => setGlLost(false)
    canvas.addEventListener('webglcontextlost', onLost)
    canvas.addEventListener('webglcontextrestored', onRestored)
    unbindGlRef.current = () => {
      canvas.removeEventListener('webglcontextlost', onLost)
      canvas.removeEventListener('webglcontextrestored', onRestored)
      unbindGlRef.current = null
      environment.dispose()
    }
    // 程序化 IBL：RoomEnvironment（无参构造，three/examples/jsm/environments/RoomEnvironment.js:17）
    // 经 PMREM 生成环境贴图；room 用完 dispose，envMap 保留；不联网、不新增资源。
    const pmrem = new THREE.PMREMGenerator(gl)
    const room = new RoomEnvironment()
    const environment = pmrem.fromScene(room, 0.04)
    scene.environment = environment.texture
    room.dispose()
    pmrem.dispose()
  }

  // 组件卸载：真正移除 DOM 监听（读 ref，不会拿到过期闭包）
  useEffect(
    () => () => {
      if (unbindGlRef.current) unbindGlRef.current()
    },
    [],
  )

  // 画布本身不产出文本：给读屏用户一段可读的造型摘要，而不是一个无名 canvas。
  const outfitNames = [
    byId(TOPS, outfit?.top)?.name,
    outfit?.outer && outfit.outer !== 'o-none' ? byId(OUTERS, outfit.outer)?.name : null,
    byId(BOTTOMS, outfit?.bottom)?.name,
    byId(SHOES, outfit?.shoes)?.name,
    ...(Array.isArray(outfit?.accs) ? outfit.accs.map((id) => byId(ACCS, id)?.name) : []),
  ].filter(Boolean)
  const canvasLabel = `3D 试衣间：${outfitNames.join('、') || '默认造型'}。可拖动旋转。`

  return (
    <div className="stage-canvas-wrap">
      <Canvas
        role="img"
        aria-label={canvasLabel}
        dpr={[1.25, 2]}
        // three 0.186 移除了 PCFSoftShadowMap，R3F 的布尔 props 仍会去设它并触发警告。
        // "percentage" 对应 PCFShadowMap；柔化交给 light 的 shadow-radius。
        shadows="percentage"
        // 非「可见 + 自动旋转」时走 demand：没有 invalidate 就一帧都不画。
        frameloop={frameloop}
        camera={{ position: [0.85, 1.5, 3.85], fov: 29 }}
        gl={{ alpha: true, antialias: true }}
        onCreated={handleCreated}
      >
        <hemisphereLight args={['#ffffff', '#c9c2ae', 0.79]} />
        <directionalLight
          position={[2.5, 4, 3]}
          intensity={1.82}
          castShadow
          shadow-mapSize={[1024, 1024]}
          shadow-radius={3}
          shadow-bias={-0.0005}
          shadow-normalBias={0.02}
          shadow-camera-left={-0.6}
          shadow-camera-right={0.6}
          shadow-camera-top={2.1}
          shadow-camera-bottom={-0.2}
          shadow-camera-near={0.5}
          shadow-camera-far={12}
        />
        <directionalLight position={[-3, 2.5, -2.5]} intensity={0.42} color="#e8eeff" />
        <directionalLight position={[0, 1.2, -4]} intensity={0.3} />
        <directionalLight position={[0, 2.6, 3.6]} intensity={0.26} color="#ffe8d0" />
        <Mannequin outfit={outfit} transform={transform} fitPreview={fitPreview} />
        <RedrawOnOutfit outfit={outfit} transform={transform} fitPreview={fitPreview} />
        {/* 不传 frames：drei 默认 Infinity，但这里的 Canvas 已切到 demand 渲染循环，
            所以它只会在真正出帧时才计算（闲置时零成本），换装后也必然重算。
            刻意不用 frames={1}：那需要靠 key 重挂载才能刷新，而每次重挂载都会新建
            两个 512² RenderTarget 且 drei 卸载时不 dispose，反而漏 GPU 显存。 */}
        <ContactShadows
          position={[0, -0.002, 0]}
          scale={2.6}
          blur={2.6}
          opacity={0.58}
          far={0.62}
          resolution={512}
          color="#3a3428"
        />
        <CameraRig transform={transform} view={{ ...view, spinning: frameloop === 'always' }} />
      </Canvas>
      {glLost && (
        <div className="stage-gl-lost" role="status">
          3D 预览已暂停（图形上下文丢失），请刷新页面
        </div>
      )}
    </div>
  )
}
