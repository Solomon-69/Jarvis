// The mark's colours: sky flowing through a round drop of glass. Drawn by the graphics chip from a few lines of
// arithmetic, compiled at the first use, so the build needs no Metal tools. The app icon is the same flow filling its tile.
import Metal
import QuartzCore

/// `stir`, 0 to 1: how much the edge ripples and the colours churn on top of their slow flow. The size stays. `warm`, 0 to 1: from navy blue
/// to Claude's orange (BrandTheme).
struct OrbLook { var phase: Float = 3, tile: Float = 0, pixel: Float = 0, stir: Float = 0, warm: Float = 0 }

final class OrbShader {
    static let shared = OrbShader()
    let device: MTLDevice
    private let queue: MTLCommandQueue, pipeline: MTLRenderPipelineState

    private init?() {
        guard let device = MTLCreateSystemDefaultDevice(), let queue = device.makeCommandQueue(),
              let library = try? device.makeLibrary(source: Self.source, options: nil) else { return nil }
        let d = MTLRenderPipelineDescriptor()
        d.vertexFunction = library.makeFunction(name: "corner")
        d.fragmentFunction = library.makeFunction(name: "orb")
        d.colorAttachments[0].pixelFormat = .bgra8Unorm
        guard let pipeline = try? device.makeRenderPipelineState(descriptor: d) else { return nil }
        (self.device, self.queue, self.pipeline) = (device, queue, pipeline)
    }

    private func encode(_ look: OrbLook, to texture: MTLTexture, in buffer: MTLCommandBuffer) {
        let pass = MTLRenderPassDescriptor()
        pass.colorAttachments[0].texture = texture
        pass.colorAttachments[0].loadAction = .clear
        pass.colorAttachments[0].storeAction = .store
        pass.colorAttachments[0].clearColor = MTLClearColor(red: 0, green: 0, blue: 0, alpha: 0)
        guard let e = buffer.makeRenderCommandEncoder(descriptor: pass) else { return }
        var l = look
        l.pixel = 3 / Float(texture.width)
        e.setRenderPipelineState(pipeline)
        e.setFragmentBytes(&l, length: MemoryLayout<OrbLook>.stride, index: 0)
        e.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: 3)
        e.endEncoding()
    }

    func draw(_ look: OrbLook, on layer: CAMetalLayer) {
        guard let next = layer.nextDrawable(), let buffer = queue.makeCommandBuffer() else { return }
        encode(look, to: next.texture, in: buffer)
        buffer.present(next)
        buffer.commit()
    }

    /// A still, `px` pixels wide.
    func still(_ look: OrbLook, px: Int) -> CGImage? {
        let d = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .bgra8Unorm, width: px, height: px, mipmapped: false)
        d.usage = [.renderTarget]
        d.storageMode = .shared
        guard px > 0, let t = device.makeTexture(descriptor: d), let buffer = queue.makeCommandBuffer() else { return nil }
        encode(look, to: t, in: buffer)
        buffer.commit()
        buffer.waitUntilCompleted()
        var bytes = [UInt8](repeating: 0, count: px * px * 4)
        t.getBytes(&bytes, bytesPerRow: px * 4, from: MTLRegionMake2D(0, 0, px, px), mipmapLevel: 0)
        let info = CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue
        return CGDataProvider(data: Data(bytes) as CFData).flatMap {
            CGImage(width: px, height: px, bitsPerComponent: 8, bitsPerPixel: 32, bytesPerRow: px * 4, space: CGColorSpace(name: CGColorSpace.sRGB)!,
                    bitmapInfo: CGBitmapInfo(rawValue: info), provider: $0, decode: nil, shouldInterpolate: true, intent: .defaultIntent)
        }
    }

    /// Simplex noise after Ashima Arts and Stefan Gustavson (MIT).
    private static let source = """
    #include <metal_stdlib>
    using namespace metal;
    struct Look { float phase, tile, pixel, stir, warm; };
    struct At { float4 position [[position]]; float2 p; };
    vertex At corner(uint i [[vertex_id]]) { float2 v = float2(i == 1 ? 3.0 : -1.0, i == 2 ? 3.0 : -1.0); return { float4(v, 0, 1), v }; }
    static float3 m289(float3 x) { return x - floor(x / 289.0) * 289.0; }
    static float4 m289(float4 x) { return x - floor(x / 289.0) * 289.0; }
    static float4 perm(float4 x) { return m289((x * 34.0 + 1.0) * x); }
    static float sn(float3 v) {
      float3 i = floor(v + dot(v, float3(1.0 / 3.0))), x0 = v - i + dot(i, float3(1.0 / 6.0));
      float3 g = step(x0.yzx, x0.xyz), l = 1.0 - g, i1 = min(g, l.zxy), i2 = max(g, l.zxy);
      float3 x1 = x0 - i1 + 1.0 / 6.0, x2 = x0 - i2 + 1.0 / 3.0, x3 = x0 - 0.5; i = m289(i);
      float4 p = perm(perm(perm(i.z + float4(0, i1.z, i2.z, 1)) + i.y + float4(0, i1.y, i2.y, 1)) + i.x + float4(0, i1.x, i2.x, 1));
      float4 j = p - 49.0 * floor(p / 49.0), x_ = floor(j / 7.0), y_ = floor(j - 7.0 * x_);
      float4 x = (x_ * 2.0 + 0.5) / 7.0 - 1.0, y = (y_ * 2.0 + 0.5) / 7.0 - 1.0, h = 1.0 - abs(x) - abs(y);
      float4 b0 = float4(x.xy, y.xy), b1 = float4(x.zw, y.zw), s0 = floor(b0) * 2.0 + 1.0, s1 = floor(b1) * 2.0 + 1.0, sh = -step(h, float4(0));
      float4 a0 = b0.xzyw + s0.xzyw * sh.xxyy, a1 = b1.xzyw + s1.xzyw * sh.zzww;
      float3 p0 = float3(a0.xy, h.x), p1 = float3(a0.zw, h.y), p2 = float3(a1.xy, h.z), p3 = float3(a1.zw, h.w);
      float4 n = 1.79284291400159 - 0.85373472095314 * float4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3));
      p0 *= n.x; p1 *= n.y; p2 *= n.z; p3 *= n.w;
      float4 q = max(0.6 - float4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0); q *= q;
      return 42.0 * dot(q * q, float4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
    }
    static float3 ramp(float t, float v) {
      float w = max(v, 0.0), k = max(-v, 0.0); // below 0: black glass, while Codex works the Mac
      float3 a = mix(float3(0.035, 0.075, 0.33), float3(0.78, 0.31, 0.16), w), b = mix(float3(0.065, 0.165, 0.56), float3(0.87, 0.44, 0.29), w);
      float3 c = mix(float3(0.15, 0.33, 0.80), float3(0.95, 0.59, 0.44), w), d = mix(float3(0.55, 0.71, 1), float3(1, 0.83, 0.73), w); t = clamp(t, 0.0, 1.0);
      float3 e = t < 0.33 ? mix(a, b, t / 0.33) : t < 0.68 ? mix(b, c, (t - 0.33) / 0.35) : mix(c, d, (t - 0.68) / 0.32);
      return mix(e, float3(0.55 * dot(e, float3(0.3, 0.5, 0.2))), k);
    }
    static float3 flow(float2 p, float s, float ph, float w) {
      float2 q = float2(sn(float3(p * s, ph * 0.22)), sn(float3(p * s + 4.7, ph * 0.19)));
      return ramp(0.5 + 0.4 * sn(float3(p * s * 0.95 + q * 0.58, ph * 0.17 + 3.0)) + 0.2 * p.y - 0.07 * p.x, w);
    }
    fragment float4 orb(At in [[stage_in]], constant Look &k [[buffer(0)]]) {
      float2 p = in.p; float r = length(p), a = atan2(p.y, p.x), ph = k.phase;
      if (k.tile > 0.5) return float4(clamp(flow(p, 0.62, ph, k.warm), 0.0, 1.0), 1);
      float edge = 0.05 * (0.8 * sn(float3(cos(a) * 0.7, sin(a) * 0.7, ph * 0.42)) + 0.22 * sn(float3(cos(a) * 1.15, sin(a) * 1.15, ph * 0.6 + 9.0)));
      edge = mix(edge, edge * 0.5 + 0.034 * sn(float3(cos(a) * 1.25, sin(a) * 1.25, ph * 0.75 + 20.0)), k.stir);
      float R = min(0.93 * (1.0 + edge), 0.99);
      float2 u = p / 1.2; float ru = r / 1.2, Ru = R / 1.2;
      float A = smoothstep(k.pixel, -k.pixel, r - R), e = smoothstep(Ru - 0.3, Ru, ru);
      float3 c = flow(u + k.stir * 0.16 * float2(sin(ph * 0.55), cos(ph * 0.43)), 0.8, ph, k.warm); c = mix(c, c * mix(float3(0.5, 0.7, 0.95), float3(0.95, 0.7, 0.5), k.warm), e * 0.4);
      c += mix(float3(0.36, 0.46, 0.72), float3(0.7, 0.55, 0.42), k.warm) * smoothstep(Ru - 0.075, Ru - 0.01, ru) * (0.18 + 0.3 * smoothstep(-0.3, 0.8, u.y));
      c += float3(0.5, 0.6, 0.6) * smoothstep(0.46, 0.0, length((u - float2(-0.2, 0.44)) * float2(0.8, 1.3))) * 0.3;
      return float4(clamp(c, 0.0, 1.0) * A, A);
    }
    """
}
