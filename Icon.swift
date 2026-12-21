import AppKit

let sizes = [16,32,128,256,512]
for size in sizes {
    for scale in 1...2 {
        let width = size * scale
        let bitmap = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: width, pixelsHigh: width,
            bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
        NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: bitmap)
        let factor = CGFloat(width) / 44
        NSGraphicsContext.current!.cgContext.scaleBy(x: factor, y: factor)
        NSColor(calibratedWhite: 0.14, alpha: 1).setFill()
        NSBezierPath(roundedRect: NSRect(x: 4,y: 4,width: 36,height: 36), xRadius: 9,yRadius: 9).fill()
        let stroke = NSBezierPath()
        stroke.move(to: NSPoint(x: 12,y: 24))
        for pt in [(26,32),(14,14),(32,25),(24,12)] { stroke.line(to: NSPoint(x: pt.0,y: pt.1)) }
        NSColor(srgbRed: 1,green: 0.52,blue: 0.43,alpha: 1).setStroke()
        stroke.lineJoinStyle = .round
        stroke.lineCapStyle = .round
        stroke.lineWidth = 5.25
        stroke.stroke()
        let file = ".build/App.iconset/icon_\(size)x\(size)\(scale == 1 ? "" : "@2x").png"
        try bitmap.representation(using: .png,properties: [:])!.write(to: URL(fileURLWithPath: file))
    }
}
