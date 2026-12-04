package com.example.pbl6.service;

import com.example.pbl6.dto.report.AdminReportSummaryResponse;

import java.time.LocalDate;

public interface AdminReportService {
    AdminReportSummaryResponse getSummaryReport(LocalDate from, LocalDate to);
}
