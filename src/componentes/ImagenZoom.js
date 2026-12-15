import React, { useRef, memo } from 'react';
import { Animated, View, Platform } from 'react-native';
import { Image } from 'expo-image';
import {
  PinchGestureHandler,
  PanGestureHandler,
  State,
} from 'react-native-gesture-handler';

// Convertir expo-image en un componente animable
const AnimatedExpoImage = Animated.createAnimatedComponent(Image);

/**
 * ImagenZoom
 * Imagen con pinch-to-zoom + arrastre (pan) directamente en la pantalla.
 * - Pellizca con dos dedos para acercar/alejar (hasta 5×)
 * - Arrastra con un dedo para mover la imagen cuando está ampliada
 * - Al volver a escala 1, la imagen regresa al centro automáticamente
 */
const ImagenZoom = memo(function ImagenZoom({ uri, style }) {
  // ── Zoom ──────────────────────────────────────────────
  const scaleAnim = useRef(new Animated.Value(1)).current;
  const escalaGuardada = useRef(1);

  // ── Posición ──────────────────────────────────────────
  const translateX = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(0)).current;
  const offsetX = useRef(0);
  const offsetY = useRef(0);

  // ── Referencias para gestos simultáneos ───────────────
  const pinchRef = useRef(null);
  const panRef = useRef(null);

  // ── Handlers de ZOOM ──────────────────────────────────
  const alPellizcar = ({ nativeEvent }) => {
    const nueva = Math.min(
      Math.max(escalaGuardada.current * nativeEvent.scale, 1),
      5
    );
    scaleAnim.setValue(nueva);
  };

  const alCambiarEstadoPinch = ({ nativeEvent }) => {
    if (nativeEvent.oldState === State.ACTIVE) {
      const nueva = Math.min(
        Math.max(escalaGuardada.current * nativeEvent.scale, 1),
        5
      );
      escalaGuardada.current = nueva;
      scaleAnim.setValue(nueva);

      // Si volvió a escala 1, centrar la imagen suavemente
      if (nueva === 1) {
        offsetX.current = 0;
        offsetY.current = 0;
        Animated.spring(translateX, { toValue: 0, useNativeDriver: true, bounciness: 2 }).start();
        Animated.spring(translateY, { toValue: 0, useNativeDriver: true, bounciness: 2 }).start();
      }
    }
  };

  // ── Handlers de ARRASTRE ──────────────────────────────
  const alDesplazar = ({ nativeEvent }) => {
    // Solo permitir arrastrar si está ampliada
    if (escalaGuardada.current > 1) {
      translateX.setValue(offsetX.current + nativeEvent.translationX);
      translateY.setValue(offsetY.current + nativeEvent.translationY);
    }
  };

  const alCambiarEstadoPan = ({ nativeEvent }) => {
    if (nativeEvent.oldState === State.ACTIVE && escalaGuardada.current > 1) {
      offsetX.current += nativeEvent.translationX;
      offsetY.current += nativeEvent.translationY;
    }
  };

  if (Platform.OS === 'web') {
    return (
      <View style={style}>
        <Image
          source={{ uri }}
          style={{ width: '100%', height: '100%' }}
          contentFit="contain"
          cachePolicy="memory-disk"
        />
      </View>
    );
  }

  return (
    <View style={style}>
      <PanGestureHandler
        ref={panRef}
        onGestureEvent={alDesplazar}
        onHandlerStateChange={alCambiarEstadoPan}
        simultaneousHandlers={pinchRef}
        minPointers={1}
        maxPointers={2}
      >
        <Animated.View style={{ flex: 1 }}>
          <PinchGestureHandler
            ref={pinchRef}
            onGestureEvent={alPellizcar}
            onHandlerStateChange={alCambiarEstadoPinch}
            simultaneousHandlers={panRef}
          >
            <AnimatedExpoImage
              source={{ uri }}
              style={{
                width: '100%',
                height: '100%',
                transform: [
                  { scale: scaleAnim },
                  { translateX: translateX },
                  { translateY: translateY },
                ],
              }}
              contentFit="contain"
              cachePolicy="memory-disk"
            />
          </PinchGestureHandler>
        </Animated.View>
      </PanGestureHandler>
    </View>
  );
});

export default ImagenZoom;
