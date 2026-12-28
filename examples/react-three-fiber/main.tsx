import { Canvas } from '@react-three/fiber'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { WebGPURenderer } from 'three/webgpu'
import { Crowd, type Guest } from './people'

const GUESTS: Guest[] = [
  {
    who: { seed: 7, sex: 'female', height: 1.68, weight: 64 },
    options: { at: [-1.2, 0, 0] },
    onReady: (ana) => ana.do('walk', { to: [-0.2, 0, 0.6] }),
  },
  {
    who: { seed: 12, sex: 'male', height: 1.82, weight: 90 },
    options: { at: [0.8, 0, 0] },
  },
]

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Canvas
      shadows
      camera={{ position: [0, 1.4, 5], fov: 30 }}
      onCreated={({ camera }) => camera.lookAt(0, 0.9, 0)}
      // the people need this renderer;
      // it also runs where only WebGL 2 is there
      gl={async (props) => {
        type Options = ConstructorParameters<typeof WebGPURenderer>[0]
        const renderer = new WebGPURenderer(props as Options)
        await renderer.init()
        return renderer
      }}
    >
      <color attach="background" args={['#d9d6d0']} />
      <hemisphereLight args={['#fff', '#8a8178', 1.5]} />
      <directionalLight
        position={[2, 4, 3]}
        intensity={3}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-normalBias={0.02}
      >
        <orthographicCamera
          attach="shadow-camera"
          args={[-2.5, 2.5, 2.5, -2.5, 1, 10]}
        />
      </directionalLight>
      <mesh rotation-x={-Math.PI / 2} receiveShadow>
        <circleGeometry args={[4, 48]} />
        <meshStandardMaterial color="#c9c4bb" roughness={1} />
      </mesh>
      <Crowd guests={GUESTS} />
    </Canvas>
  </StrictMode>,
)
