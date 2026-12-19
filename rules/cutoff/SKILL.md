# Shift cutoff | รอบการนับ
Use a half-open shift window. Include an event at the opening instant and exclude an event exactly at closing. Compare instants with explicit offsets, even across midnight. Never compare local calendar dates alone. Count stock at closing before the next shift's first movement. If a boundary or event time lacks an offset, request a timestamp before allocating it.

ตัวอย่าง รอบสองทุ่มถึงตีสอง ให้รวมรายการตอนสองทุ่มพอดี รายการตอนตีสองพอดีเป็นของรอบถัดไป
