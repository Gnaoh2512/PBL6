package com.example.pbl6.dto.billing;

import jakarta.validation.constraints.NotNull;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class TransferRoomRequest {
    /**
     * ID phòng cũ muốn đổi (tùy chọn nếu đơn chỉ có 1 phòng đang CHECKED_IN)
     */
    private Integer fromRoomId;

    @NotNull(message = "ID phòng đích không được để trống")
    private Integer targetRoomId;

    private String reason;
}
