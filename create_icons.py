import struct
import zlib
import os

def create_png(width, height, pixels):
    """创建 PNG 文件（纯 Python 实现）"""
    def chunk(chunk_type, data):
        c = chunk_type + data
        crc = struct.pack('>I', zlib.crc32(c) & 0xffffffff)
        return struct.pack('>I', len(data)) + c + crc
    
    # PNG 签名
    signature = b'\x89PNG\r\n\x1a\n'
    
    # IHDR chunk
    ihdr_data = struct.pack('>IIBBBBB', width, height, 8, 6, 0, 0, 0)
    ihdr = chunk(b'IHDR', ihdr_data)
    
    # IDAT chunk
    raw_data = b''
    for y in range(height):
        raw_data += b'\x00'  # 过滤器字节
        for x in range(width):
            idx = (y * width + x) * 4
            raw_data += bytes(pixels[idx:idx+4])
    
    compressed = zlib.compress(raw_data)
    idat = chunk(b'IDAT', compressed)
    
    # IEND chunk
    iend = chunk(b'IEND', b'')
    
    return signature + ihdr + idat + iend

def create_icon(filename, r, g, b, shape='circle'):
    """创建简单的图标"""
    size = 81  # 微信推荐 81x81 像素
    pixels = [0] * (size * size * 4)
    
    center = size // 2
    radius = size // 3
    
    for y in range(size):
        for x in range(size):
            idx = (y * size + x) * 4
            
            if shape == 'circle':
                # 圆形
                dist = ((x - center) ** 2 + (y - center) ** 2) ** 0.5
                if dist <= radius:
                    pixels[idx] = r
                    pixels[idx + 1] = g
                    pixels[idx + 2] = b
                    pixels[idx + 3] = 255
                else:
                    pixels[idx + 3] = 0  # 透明
            
            elif shape == 'square':
                # 方形（带圆角效果）
                margin = size // 4
                if margin <= x < size - margin and margin <= y < size - margin:
                    pixels[idx] = r
                    pixels[idx + 1] = g
                    pixels[idx + 2] = b
                    pixels[idx + 3] = 255
                else:
                    pixels[idx + 3] = 0
            
            elif shape == 'house':
                # 房屋形状（家庭图标）
                # 屋顶（三角形）
                roof_top = size // 4
                roof_bottom = size * 2 // 3
                if roof_top <= y <= roof_bottom:
                    progress = (y - roof_top) / (roof_bottom - roof_top)
                    half_width = int(progress * (size // 3))
                    if center - half_width <= x <= center + half_width:
                        pixels[idx] = r
                        pixels[idx + 1] = g
                        pixels[idx + 2] = b
                        pixels[idx + 3] = 255
                
                # 房体（矩形）
                body_top = size * 2 // 3
                body_bottom = size * 3 // 4
                if body_top <= y <= body_bottom:
                    if center - size // 3 <= x <= center + size // 3:
                        pixels[idx] = r
                        pixels[idx + 1] = g
                        pixels[idx + 2] = b
                        pixels[idx + 3] = 255
                else:
                    pixels[idx + 3] = 0
            else:
                pixels[idx + 3] = 0
    
    png_data = create_png(size, size, pixels)
    with open(filename, 'wb') as f:
        f.write(png_data)
    print(f"已创建: {filename}")

# 获取脚本所在目录
script_dir = os.path.dirname(os.path.abspath(__file__))
images_dir = os.path.join(script_dir, 'images')

# 确保 images 目录存在
os.makedirs(images_dir, exist_ok=True)

# 创建图标
# 日程图标（日历形状）- 蓝色系
create_icon(os.path.join(images_dir, 'schedule.png'), 153, 153, 153, 'square')  # 灰色（未选中）
create_icon(os.path.join(images_dir, 'schedule-active.png'), 26, 115, 232, 'square')  # 蓝色（选中）

# 家庭图标（房屋形状）- 绿色系
create_icon(os.path.join(images_dir, 'family.png'), 153, 153, 153, 'house')  # 灰色（未选中）
create_icon(os.path.join(images_dir, 'family-active.png'), 7, 193, 96, 'house')  # 绿色（选中）

# 我的图标（圆形）- 紫色系
create_icon(os.path.join(images_dir, 'profile.png'), 153, 153, 153, 'circle')  # 灰色（未选中）
create_icon(os.path.join(images_dir, 'profile-active.png'), 132, 13, 195, 'circle')  # 紫色（选中）

print("\n所有图标创建完成！")
print(f"图标位置: {images_dir}")
