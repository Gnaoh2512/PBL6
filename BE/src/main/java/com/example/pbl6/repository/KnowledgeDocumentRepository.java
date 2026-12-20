package com.example.pbl6.repository;

import com.example.pbl6.entity.KnowledgeDocument;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface KnowledgeDocumentRepository extends JpaRepository<KnowledgeDocument, Long> {
    Optional<KnowledgeDocument> findByDocCode(String docCode);
    boolean existsByDocCode(String docCode);
    List<KnowledgeDocument> findAllByOrderByUpdatedAtDesc();
    List<KnowledgeDocument> findByStatusOrderByUpdatedAtDesc(String status);
}
