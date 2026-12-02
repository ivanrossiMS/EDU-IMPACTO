export const CALENDAR_EVENT_MODAL_STYLES = `
        /* ── Modal Novo / Editar Evento (Desktop & Mobile) ── */
        .ad-ev-modal-overlay {
          position: fixed !important;
          inset: 0 !important;
          background: rgba(15, 23, 42, 0.72) !important;
          backdrop-filter: blur(8px) !important;
          -webkit-backdrop-filter: blur(8px) !important;
          z-index: 100000 !important;
          display: flex !important;
          align-items: center !important;
          justify-content: center !important;
          padding: 16px !important;
          overflow: hidden !important;
          overscroll-behavior: contain !important;
          box-sizing: border-box !important;
        }
        .ad-ev-modal-card {
          width: 100% !important;
          max-width: 560px !important;
          max-height: 90dvh !important;
          background: #ffffff !important;
          border-radius: 26px !important;
          box-shadow: 0 28px 64px -12px rgba(15, 23, 42, 0.35), 0 0 0 1px rgba(226, 232, 240, 0.8) !important;
          display: flex !important;
          flex-direction: column !important;
          overflow: hidden !important;
          margin: auto !important;
          box-sizing: border-box !important;
          min-width: 0 !important;
          font-family: 'Outfit', sans-serif !important;
        }
        .ad-ev-modal-header {
          display: flex !important;
          align-items: center !important;
          justify-content: space-between !important;
          gap: 12px !important;
          padding: 18px 22px 15px !important;
          border-bottom: 1px solid #f1f5f9 !important;
          background: linear-gradient(180deg, #ffffff 0%, #fafbff 100%) !important;
          flex-shrink: 0 !important;
          box-sizing: border-box !important;
        }
        .ad-ev-modal-close {
          width: 38px !important;
          height: 38px !important;
          min-width: 38px !important;
          min-height: 38px !important;
          padding: 0 !important;
          border-radius: 12px !important;
          background: #f8fafc !important;
          border: 1px solid #e2e8f0 !important;
          color: #64748b !important;
          display: inline-flex !important;
          align-items: center !important;
          justify-content: center !important;
          cursor: pointer !important;
          flex-shrink: 0 !important;
          transition: all 0.16s ease !important;
        }
        .ad-ev-modal-close:hover:not(:disabled) {
          background: #f1f5f9 !important;
          color: #0f172a !important;
          border-color: #cbd5e1 !important;
        }
        .ad-ev-modal-body {
          padding: 16px 20px !important;
          background: #f8fafc !important;
          overflow-y: auto !important;
          overflow-x: hidden !important;
          -webkit-overflow-scrolling: touch !important;
          overscroll-behavior: contain !important;
          display: flex !important;
          flex-direction: column !important;
          gap: 12px !important;
          flex: 1 1 auto !important;
          min-width: 0 !important;
          width: 100% !important;
          box-sizing: border-box !important;
        }
        .ad-ev-section {
          background: #ffffff !important;
          border: 1px solid #e2e8f0 !important;
          border-radius: 18px !important;
          padding: 14px 15px !important;
          display: flex !important;
          flex-direction: column !important;
          gap: 12px !important;
          width: 100% !important;
          min-width: 0 !important;
          max-width: 100% !important;
          box-sizing: border-box !important;
          box-shadow: 0 1px 2px rgba(15, 23, 42, 0.03) !important;
        }
        .ad-ev-section-header {
          display: flex !important;
          align-items: center !important;
          justify-content: space-between !important;
          gap: 8px !important;
          padding-bottom: 8px !important;
          border-bottom: 1px solid #f1f5f9 !important;
        }
        .ad-ev-section-title {
          display: inline-flex !important;
          align-items: center !important;
          gap: 7px !important;
          font-size: 12px !important;
          font-weight: 800 !important;
          color: #1e293b !important;
          letter-spacing: -0.01em !important;
          font-family: 'Outfit', sans-serif !important;
        }
        .ad-ev-modal-footer {
          display: flex !important;
          align-items: center !important;
          justify-content: flex-end !important;
          gap: 10px !important;
          padding: 14px 22px 16px !important;
          border-top: 1px solid #e2e8f0 !important;
          background: #ffffff !important;
          flex-shrink: 0 !important;
          width: 100% !important;
          box-sizing: border-box !important;
        }
        .ad-ev-field {
          display: flex !important;
          flex-direction: column !important;
          min-width: 0 !important;
          max-width: 100% !important;
          width: 100% !important;
          box-sizing: border-box !important;
        }
        .ad-ev-label {
          font-size: 11px !important;
          font-weight: 800 !important;
          color: #475569 !important;
          text-transform: uppercase !important;
          letter-spacing: 0.04em !important;
          margin: 0 0 6px 0 !important;
          display: flex !important;
          align-items: center !important;
          gap: 5px !important;
          line-height: 1.2 !important;
          font-family: 'Outfit', sans-serif !important;
        }
        .ad-ev-input,
        .ad-ev-select {
          width: 100% !important;
          min-width: 0 !important;
          max-width: 100% !important;
          height: 44px !important;
          min-height: 44px !important;
          border-radius: 12px !important;
          font-size: 14px !important;
          font-weight: 600 !important;
          color: #0f172a !important;
          background: #f8fafc !important;
          border: 1.5px solid #e2e8f0 !important;
          padding: 0 12px !important;
          box-sizing: border-box !important;
          transition: all 0.16s ease !important;
          font-family: 'Outfit', 'Inter', sans-serif !important;
          outline: none !important;
          margin: 0 !important;
        }
        input[type="date"].ad-ev-input,
        input[type="time"].ad-ev-input {
          -webkit-appearance: none !important;
          appearance: none !important;
          display: flex !important;
          align-items: center !important;
          inline-size: 100% !important;
          min-inline-size: 0 !important;
          max-inline-size: 100% !important;
          overflow: hidden !important;
          text-align: left !important;
          line-height: normal !important;
        }
        input[type="date"].ad-ev-input::-webkit-date-and-time-value,
        input[type="time"].ad-ev-input::-webkit-date-and-time-value {
          text-align: left !important;
          margin: 0 !important;
        }
        .ad-ev-input::placeholder {
          color: #94a3b8 !important;
          font-weight: 500 !important;
        }
        .ad-ev-input:focus,
        .ad-ev-select:focus {
          background: #ffffff !important;
          border-color: #6366f1 !important;
          box-shadow: 0 0 0 3px rgba(99, 102, 241, 0.12) !important;
          outline: none !important;
        }
        .ad-ev-input:disabled,
        .ad-ev-select:disabled {
          opacity: 0.55 !important;
          cursor: not-allowed !important;
          background: #f1f5f9 !important;
        }
        .ad-ev-textarea {
          height: auto !important;
          min-height: 84px !important;
          max-height: 200px !important;
          padding: 10px 12px !important;
          line-height: 1.45 !important;
          resize: vertical !important;
        }
        .ad-ev-input.ad-ev-select-dot,
        .ad-ev-select.ad-ev-select-dot,
        select.ad-ev-select-dot {
          padding-left: 34px !important;
          padding-right: 36px !important;
          cursor: pointer !important;
          -webkit-appearance: none !important;
          appearance: none !important;
          background-image: none !important;
        }
        .ad-ev-input-icon {
          padding-left: 38px !important;
        }
        .ad-ev-grid-2 {
          display: grid !important;
          grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
          gap: 12px !important;
          width: 100% !important;
          min-width: 0 !important;
          max-width: 100% !important;
          box-sizing: border-box !important;
        }
        .ad-ev-allday-card {
          display: flex !important;
          align-items: center !important;
          justify-content: space-between !important;
          gap: 12px !important;
          padding: 11px 13px !important;
          background: #f8fafc !important;
          border-radius: 14px !important;
          border: 1.5px solid #e2e8f0 !important;
          cursor: pointer !important;
          user-select: none !important;
          transition: all 0.16s ease !important;
          width: 100% !important;
          min-width: 0 !important;
          box-sizing: border-box !important;
          position: relative !important;
        }
        .ad-ev-allday-card:hover {
          border-color: #cbd5e1 !important;
          background: #f1f5f9 !important;
        }
        .ad-ev-allday-card:has(input:checked) {
          background: rgba(99, 102, 241, 0.06) !important;
          border-color: rgba(99, 102, 241, 0.35) !important;
        }
        .ad-ev-switch-track {
          width: 42px !important;
          height: 24px !important;
          border-radius: 999px !important;
          background: #cbd5e1 !important;
          position: relative !important;
          transition: background 0.2s ease !important;
          flex-shrink: 0 !important;
        }
        .ad-ev-allday-card:has(input:checked) .ad-ev-switch-track {
          background: #6366f1 !important;
        }
        .ad-ev-switch-thumb {
          width: 20px !important;
          height: 20px !important;
          border-radius: 50% !important;
          background: #ffffff !important;
          position: absolute !important;
          top: 2px !important;
          left: 2px !important;
          box-shadow: 0 1px 3px rgba(0, 0, 0, 0.2) !important;
          transition: transform 0.2s cubic-bezier(0.22, 1, 0.36, 1) !important;
        }
        .ad-ev-allday-card:has(input:checked) .ad-ev-switch-thumb {
          transform: translateX(18px) !important;
        }
        .ad-ev-vis-box {
          padding: 14px 15px !important;
          background: #ffffff !important;
          border-radius: 18px !important;
          border: 1px solid #e2e8f0 !important;
          width: 100% !important;
          min-width: 0 !important;
          max-width: 100% !important;
          box-sizing: border-box !important;
          box-shadow: 0 1px 2px rgba(15, 23, 42, 0.03) !important;
        }

        /* ── Visibilidade Selector Tabs & Picker Cards ── */
        .ad-vis-tabs {
          display: grid !important;
          grid-template-columns: repeat(3, minmax(0, 1fr)) !important;
          gap: 6px !important;
          background: #eef2f6 !important;
          padding: 4px !important;
          border-radius: 13px !important;
          width: 100% !important;
          min-width: 0 !important;
          box-sizing: border-box !important;
        }
        .ad-vis-tab-btn {
          min-width: 0 !important;
          padding: 8px 6px !important;
          border-radius: 10px !important;
          font-size: 11.5px !important;
          font-weight: 700 !important;
          background: transparent !important;
          border: 1px solid transparent !important;
          color: #64748b !important;
          cursor: pointer !important;
          transition: all 0.18s ease !important;
          display: flex !important;
          align-items: center !important;
          justify-content: center !important;
          gap: 6px !important;
          line-height: 1.2 !important;
          text-align: center !important;
          font-family: 'Outfit', sans-serif !important;
        }
        .ad-vis-tab-btn:hover {
          color: #334155 !important;
        }
        .ad-vis-tab-btn.active {
          background: #ffffff !important;
          color: #4f46e5 !important;
          border-color: rgba(99, 102, 241, 0.16) !important;
          box-shadow: 0 2px 8px rgba(15, 23, 42, 0.06) !important;
          font-weight: 800 !important;
        }
        .ad-vis-tab-icon {
          display: flex !important;
          align-items: center !important;
          justify-content: center !important;
          flex-shrink: 0 !important;
        }
        .ad-vis-label-short {
          display: none !important;
        }
        .ad-vis-panel-all {
          padding: 12px 14px !important;
          background: rgba(16, 185, 129, 0.06) !important;
          border-radius: 13px !important;
          border: 1.5px dashed rgba(16, 185, 129, 0.3) !important;
          display: flex !important;
          flex-direction: column !important;
          gap: 10px !important;
        }
        .ad-vis-picker-card {
          width: 100% !important;
          padding: 11px 13px !important;
          background: #ffffff !important;
          border-radius: 13px !important;
          border: 1.5px solid #e2e8f0 !important;
          cursor: pointer !important;
          display: flex !important;
          align-items: center !important;
          justify-content: space-between !important;
          gap: 10px !important;
          transition: all 0.16s ease !important;
          text-align: left !important;
          box-sizing: border-box !important;
        }
        .ad-vis-picker-card:hover {
          border-color: #6366f1 !important;
          box-shadow: 0 4px 12px rgba(99, 102, 241, 0.08) !important;
        }
        .ad-ev-btn-cancel {
          height: 44px !important;
          min-height: 44px !important;
          padding: 0 18px !important;
          border-radius: 12px !important;
          font-family: 'Outfit', sans-serif !important;
          font-size: 13.5px !important;
          font-weight: 700 !important;
          color: #475569 !important;
          background: #ffffff !important;
          border: 1.5px solid #e2e8f0 !important;
          cursor: pointer !important;
          transition: all 0.15s ease !important;
          display: inline-flex !important;
          align-items: center !important;
          justify-content: center !important;
        }
        .ad-ev-btn-cancel:hover {
          background: #f1f5f9 !important;
          color: #0f172a !important;
        }
        .ad-ev-btn-save,
        .ad-ev-btn-submit {
          height: 44px !important;
          min-height: 44px !important;
          padding: 0 22px !important;
          border-radius: 12px !important;
          font-family: 'Outfit', sans-serif !important;
          font-size: 13.5px !important;
          font-weight: 800 !important;
          color: #ffffff !important;
          background: linear-gradient(135deg, #6366f1 0%, #4f46e5 100%) !important;
          border: none !important;
          box-shadow: 0 8px 20px -4px rgba(99, 102, 241, 0.45) !important;
          cursor: pointer !important;
          display: inline-flex !important;
          align-items: center !important;
          justify-content: center !important;
          gap: 8px !important;
          transition: all 0.18s ease !important;
        }

        @media (max-width: 640px) {
          .ad-ev-modal-overlay {
            padding: max(14px, env(safe-area-inset-top)) 10px max(12px, env(safe-area-inset-bottom)) !important;
            align-items: center !important;
          }
          .ad-ev-modal-card {
            max-height: calc(100dvh - max(14px, env(safe-area-inset-top)) - max(12px, env(safe-area-inset-bottom))) !important;
            border-radius: 22px !important;
          }
          .ad-ev-modal-header {
            padding: 14px 16px 12px !important;
          }
          .ad-ev-modal-body {
            padding: 12px !important;
            gap: 10px !important;
          }
          .ad-ev-section {
            padding: 12px !important;
            border-radius: 16px !important;
            gap: 10px !important;
          }
          .ad-ev-section-header {
            padding-bottom: 7px !important;
          }
          .ad-ev-modal-footer {
            padding: 12px 14px 14px !important;
            display: grid !important;
            grid-template-columns: 1fr 1.4fr !important;
            gap: 8px !important;
          }
          .ad-ev-btn-cancel,
          .ad-ev-btn-save,
          .ad-ev-btn-submit {
            width: 100% !important;
            height: 46px !important;
            min-height: 46px !important;
            padding: 0 12px !important;
            font-size: 13.5px !important;
          }
          .ad-ev-input,
          .ad-ev-select {
            height: 46px !important;
            min-height: 46px !important;
            font-size: 16px !important;
            padding: 0 12px !important;
            border-radius: 12px !important;
          }
          .ad-ev-input.ad-ev-select-dot,
          .ad-ev-select.ad-ev-select-dot,
          select.ad-ev-select-dot {
            padding-left: 34px !important;
            padding-right: 36px !important;
          }
          .ad-ev-input.ad-ev-input-icon {
            padding-left: 38px !important;
          }
          .ad-ev-textarea {
            height: auto !important;
            min-height: 82px !important;
            font-size: 16px !important;
            padding: 10px 12px !important;
          }
          .ad-ev-grid-2 {
            gap: 10px !important;
          }
          .ad-ev-label {
            font-size: 11px !important;
            margin-bottom: 5px !important;
          }
          .ad-ev-allday-card {
            padding: 10px 12px !important;
          }
          .ad-ev-vis-box {
            padding: 12px !important;
            border-radius: 16px !important;
          }
          .ad-vis-tabs {
            gap: 4px !important;
            padding: 3.5px !important;
          }
          .ad-vis-tab-btn {
            flex-direction: column !important;
            gap: 3px !important;
            padding: 8px 4px !important;
            font-size: 11px !important;
          }
          .ad-vis-label-full {
            display: none !important;
          }
          .ad-vis-label-short {
            display: inline !important;
            white-space: nowrap !important;
            overflow: hidden !important;
            text-overflow: ellipsis !important;
            max-width: 100% !important;
          }
        }
        @media (max-width: 480px) {
          .ad-ev-grid-dates {
            grid-template-columns: minmax(0, 1fr) !important;
          }
        }
        @media (max-width: 345px) {
          .ad-ev-grid-2 {
            grid-template-columns: minmax(0, 1fr) !important;
          }
        }
`;
