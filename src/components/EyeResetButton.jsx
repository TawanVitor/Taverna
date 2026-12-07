import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'

function makeScleraTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 512
  const context = canvas.getContext('2d')
  const gradient = context.createLinearGradient(0, 0, 0, canvas.height)
  gradient.addColorStop(0, '#a5a4a0')
  gradient.addColorStop(0.5, '#d4d4d4')
  gradient.addColorStop(1, '#ee3838')
  context.fillStyle = gradient
  context.fillRect(0, 0, canvas.width, canvas.height)
  for (let index = 0; index < 130; index += 1) {
    const startX = Math.random() * canvas.width
    const startY = canvas.height * (0.03 + Math.random() * 0.3)
    context.beginPath()
    context.moveTo(startX, startY)
    context.bezierCurveTo(
      startX + (Math.random() - 0.5) * 70,
      startY + 35,
      startX + (Math.random() - 0.5) * 100,
      startY + 85,
      startX + (Math.random() - 0.5) * 120,
      startY + 150,
    )
    context.strokeStyle = `rgba(70, 70, 70, ${0.08 + Math.random() * 0.15})`
    context.lineWidth = 1 + Math.random() * 2
    context.stroke()
  }

  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

function makeIrisTexture() {
  const size = 512
  const middle = size / 2
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const context = canvas.getContext('2d')
  const gradient = context.createRadialGradient(middle, middle, 30, middle, middle, middle)
  gradient.addColorStop(0, '#005800')
  gradient.addColorStop(0.38, '#4c7953')
  gradient.addColorStop(0.76, '#103008')
  gradient.addColorStop(1, '#1b4404')
  context.fillStyle = gradient
  context.fillRect(0, 0, size, size)
  context.save()
  context.beginPath()
  context.arc(middle, middle, middle - 2, 0, Math.PI * 2)
  context.clip()

  for (let index = 0; index < 1500; index += 1) {
    const angle = Math.random() * Math.PI * 2
    const innerRadius = middle * (0.18 + Math.random() * 0.2)
    const outerRadius = innerRadius + middle * (0.22 + Math.random() * 0.5)
    const variation = (Math.random() - 0.5) * 0.07
    const shade = Math.random() < 0.5 ? 10 : 190 + Math.random() * 65
    context.strokeStyle = `rgba(${shade}, ${shade}, ${shade}, ${0.12 + Math.random() * 0.28})`
    context.lineWidth = 1 + Math.random() * 2
    context.beginPath()
    context.moveTo(
      middle + Math.cos(angle) * innerRadius,
      middle + Math.sin(angle) * innerRadius,
    )
    context.lineTo(
      middle + Math.cos(angle + variation) * outerRadius,
      middle + Math.sin(angle + variation) * outerRadius,
    )
    context.stroke()
  }

  context.restore()
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

export default function EyeResetButton({ onClosed, decorative = false }) {
  const canvasRef = useRef(null)
  const onClosedRef = useRef(onClosed)
  const animationFrameRef = useRef(null)
  const reopenTimeoutRef = useRef(null)
  const busyRef = useRef(false)
  const targetOpennessRef = useRef(1)
  const [webglUnavailable, setWebglUnavailable] = useState(false)

  onClosedRef.current = onClosed

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return undefined

    let renderer
    let disposed = false
    let openness = 1
    let lastFrame = performance.now()
    let gazeX = 0
    let gazeY = 0
    const eye = new THREE.Group()
    const squash = new THREE.Group()
    eye.rotation.order = 'YXZ'
    squash.add(eye)

    try {
      renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true })
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
      renderer.setClearColor(0x000000, 0)
      renderer.toneMapping = THREE.ACESFilmicToneMapping
      renderer.toneMappingExposure = 1

      const scene = new THREE.Scene()
      const camera = new THREE.PerspectiveCamera(30, 16 / 9, 0.1, 50)
      camera.position.set(0, 0, 5.2)
      scene.add(squash)

      const environmentGenerator = new THREE.PMREMGenerator(renderer)
      const environment = environmentGenerator.fromScene(new RoomEnvironment(), 0.04)
      scene.environment = environment.texture
      environmentGenerator.dispose()

      const keyLight = new THREE.PointLight(0xffffff, 60, 0, 2)
      keyLight.position.set(-2.4, 2, 3.4)
      const rimLight = new THREE.DirectionalLight(0xffffff, 1.2)
      rimLight.position.set(3, 1.5, -2.5)
      scene.add(keyLight, rimLight)

      const irisRadius = 0.5
      const corneaRadius = 0.62
      const theta = Math.asin(irisRadius)
      const corneaTheta = Math.asin(irisRadius / corneaRadius)
      const rimZ = Math.sqrt(1 - irisRadius * irisRadius)
      const corneaZ = rimZ - corneaRadius * Math.cos(corneaTheta)
      const irisZ = rimZ - 0.066

      const scleraGeometry = new THREE.SphereGeometry(
        1,
        96,
        64,
        0,
        Math.PI * 2,
        theta,
        Math.PI - 2 * theta,
      )
      scleraGeometry.rotateX(Math.PI / 2)
      const scleraMaterial = new THREE.MeshPhysicalMaterial({
        map: makeScleraTexture(),
        roughness: 0.55,
        clearcoat: 1,
        clearcoatRoughness: 0.07,
        envMapIntensity: 0.45,
      })
      eye.add(new THREE.Mesh(scleraGeometry, scleraMaterial))

      const irisMaterial = new THREE.MeshStandardMaterial({
        map: makeIrisTexture(),
        roughness: 0.55,
        envMapIntensity: 0.5,
      })
      const iris = new THREE.Mesh(new THREE.CircleGeometry(irisRadius, 96), irisMaterial)
      iris.position.z = irisZ
      eye.add(iris)

      const wallGeometry = new THREE.CylinderGeometry(
        irisRadius,
        irisRadius,
        rimZ - irisZ,
        64,
        1,
        true,
      )
      wallGeometry.rotateX(Math.PI / 2)
      const wall = new THREE.Mesh(
        wallGeometry,
        new THREE.MeshStandardMaterial({
          color: 0x151515,
          roughness: 0.8,
          side: THREE.DoubleSide,
        }),
      )
      wall.position.z = (rimZ + irisZ) / 2
      eye.add(wall)

      const pupil = new THREE.Mesh(
        new THREE.CircleGeometry(1, 64),
        new THREE.MeshBasicMaterial({ color: 0x071a0f, toneMapped: false }),
      )
      pupil.position.z = irisZ + 0.003
      eye.add(pupil)

      const corneaGeometry = new THREE.SphereGeometry(
        corneaRadius,
        72,
        48,
        0,
        Math.PI * 2,
        0,
        corneaTheta,
      )
      corneaGeometry.rotateX(Math.PI / 2)
      corneaGeometry.translate(0, 0, corneaZ)
      eye.add(new THREE.Mesh(
        corneaGeometry,
        new THREE.MeshPhysicalMaterial({
          color: 0xffffff,
          transmission: 1,
          thickness: 0.15,
          ior: 1.376,
          roughness: 0,
          envMapIntensity: 1.6,
        }),
      ))

      const resize = () => {
        const { width, height } = canvas.getBoundingClientRect()
        if (!width || !height || disposed) return
        renderer.setSize(width, height, false)
        camera.aspect = width / height
        camera.updateProjectionMatrix()
      }
      const resizeObserver = new ResizeObserver(resize)
      resizeObserver.observe(canvas)
      resize()

      const handlePointerMove = event => {
        const bounds = canvas.getBoundingClientRect()
        const eyeCenterX = bounds.left + bounds.width / 2
        const eyeCenterY = bounds.top + bounds.height / 2
        gazeX = (event.clientX - eyeCenterX) / (window.innerWidth / 2)
        gazeY = (eyeCenterY - event.clientY) / (window.innerHeight / 2)
      }
      window.addEventListener('pointermove', handlePointerMove)

      let yaw = 0
      let pitch = 0
      let nextSaccade = 0
      let saccadeX = 0
      let saccadeY = 0
      const frame = now => {
        if (disposed) return
        const delta = Math.min(0.05, (now - lastFrame) / 1000)
        lastFrame = now
        const targetOpenness = targetOpennessRef.current
        openness += (targetOpenness - openness) * (1 - Math.exp(-delta * (targetOpenness < openness ? 20 : 9)))
        if (targetOpenness === 1 && openness > 0.995) openness = 1

        if (busyRef.current && openness < 0.03) {
          openness = 0
          busyRef.current = false
          onClosedRef.current()
          reopenTimeoutRef.current = window.setTimeout(() => {
            targetOpennessRef.current = 1
          }, 700)
        }

        if (now > nextSaccade) {
          saccadeX = (Math.random() - 0.5) * 0.05
          saccadeY = (Math.random() - 0.5) * 0.03
          nextSaccade = now + 1200 + Math.random() * 3000
        }

        const halfHeight = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * (camera.position.z - 1.5)
        const targetX = THREE.MathUtils.clamp(gazeX, -3, 3) * halfHeight * camera.aspect
        const targetY = THREE.MathUtils.clamp(gazeY, -3, 3) * halfHeight
        const targetYaw = THREE.MathUtils.clamp(Math.atan2(targetX, 1.5), -0.8, 0.8)
        const targetPitch = THREE.MathUtils.clamp(
          -Math.atan2(targetY, Math.hypot(targetX, 1.5)) - (1 - openness) * 0.55,
          -0.6,
          0.6,
        )
        const movement = 1 - Math.exp(-delta * 14)
        yaw += (targetYaw + saccadeX - yaw) * movement
        pitch += (targetPitch + saccadeY - pitch) * movement
        eye.rotation.set(pitch, yaw, 0)

        const pupilRadius = THREE.MathUtils.lerp(0.215, 0.12, THREE.MathUtils.clamp(Math.hypot(gazeX, gazeY) / 1.4, 0, 1))
        pupil.scale.setScalar(pupilRadius)
        squash.scale.y = Math.max(0.012, openness)
        renderer.render(scene, camera)
        animationFrameRef.current = requestAnimationFrame(frame)
      }
      animationFrameRef.current = requestAnimationFrame(frame)

      return () => {
        disposed = true
        cancelAnimationFrame(animationFrameRef.current)
        window.clearTimeout(reopenTimeoutRef.current)
        resizeObserver.disconnect()
        window.removeEventListener('pointermove', handlePointerMove)
        environment.texture.dispose()
        scene.traverse(object => {
          if (object.geometry) object.geometry.dispose()
          if (object.material) {
            const materials = Array.isArray(object.material) ? object.material : [object.material]
            materials.forEach(material => {
              Object.values(material).forEach(value => {
                if (value?.isTexture) value.dispose()
              })
              material.dispose()
            })
          }
        })
        renderer.dispose()
      }
    } catch (error) {
      console.error('Could not initialize the 3D reset eye:', error)
      renderer?.dispose()
      setWebglUnavailable(true)
      return undefined
    }
  }, [])

  function closeEye() {
    if (busyRef.current) return
    if (webglUnavailable) {
      onClosedRef.current()
      return
    }
    busyRef.current = true
    targetOpennessRef.current = 0
  }

  const Wrapper = decorative ? 'div' : 'button'

  return (
    <Wrapper
      {...(!decorative && {
        type: 'button',
        onClick: closeEye,
        'aria-label': 'Abrir confirmação para resetar a ficha',
        title: 'Limpar ficha e voltar aos valores padrão',
      })}
      className={`${decorative ? 'cosmos-eye-display' : 'eye-reset-button ficha-meter-eye'}${webglUnavailable ? ' eye-reset-button-fallback' : ''}`}
      aria-hidden={decorative ? 'true' : undefined}
    >
      <canvas ref={canvasRef} className="eye-reset-canvas" aria-hidden="true" />
      {webglUnavailable && (
        <svg className="eye-reset-fallback" viewBox="0 0 160 90" aria-hidden="true">
          <path d="M12 45 Q80 -5 148 45 Q80 95 12 45Z" fill="#d4d4d4" stroke="#af8434" strokeWidth="3" />
          <circle cx="80" cy="45" r="25" fill="#686868" stroke="#222" strokeWidth="4" />
          <circle cx="80" cy="45" r="13" fill="#071a0f" />
          <circle cx="85" cy="39" r="4" fill="#fff" opacity=".8" />
        </svg>
      )}
      {!decorative && <span className="eye-reset-caption">O olho que tudo vê</span>}
    </Wrapper>
  )
}
