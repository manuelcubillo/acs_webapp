"use client";

import { useThree } from "@react-three/fiber";
import { useEffect } from "react";
import { PMREMGenerator } from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

/** Studio light shared by every scene: soft surroundings and one sun. */
export function Stage({ shadowArea = 9 }: { shadowArea?: number }) {
  const get = useThree((state) => state.get);

  useEffect(() => {
    const { gl, scene } = get();
    const generator = new PMREMGenerator(gl);
    const environment = generator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = environment;
    scene.environmentIntensity = 0.42;
    return () => {
      scene.environment = null;
      environment.dispose();
      generator.dispose();
    };
  }, [get]);

  return (
    <>
      <ambientLight intensity={0.5} />
      <directionalLight
        position={[-6, 14, 9]}
        intensity={1.75}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-radius={5}
        shadow-bias={-0.0004}
        shadow-normalBias={0.03}
        shadow-camera-left={-shadowArea}
        shadow-camera-right={shadowArea}
        shadow-camera-top={shadowArea}
        shadow-camera-bottom={-shadowArea}
      />
    </>
  );
}
