package com.example.pbl6.dto.notification;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public record DeviceTokenRequest(
        @NotBlank
        @Size(max = 512)
        String token,
        @NotBlank
        @Pattern(regexp = "android", flags = Pattern.Flag.CASE_INSENSITIVE)
        String platform) {
}
