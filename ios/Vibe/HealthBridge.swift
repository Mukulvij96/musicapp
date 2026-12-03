import Foundation
import HealthKit
import WebKit

/// Reads Apple Health and hands the data to the Vibe web page.
///
/// page → app:  window.webkit.messageHandlers.vibe.postMessage({ type: "health:request" | "health:live" })
/// app → page:  window.vibeHealthReceive({ type: "snapshot" | "heartRate" | "error", ... })
final class HealthBridge: NSObject, WKScriptMessageHandler {
    weak var webView: WKWebView?

    private let store = HKHealthStore()
    private var heartRateQuery: HKAnchoredObjectQuery?
    private let iso = ISO8601DateFormatter()
    private let bpmUnit = HKUnit.count().unitDivided(by: .minute())

    private var readTypes: Set<HKObjectType> {
        [
            HKObjectType.workoutType(),
            HKQuantityType(.heartRate),
            HKQuantityType(.stepCount),
            HKQuantityType(.activeEnergyBurned),
            HKQuantityType(.appleExerciseTime),
            HKQuantityType(.distanceWalkingRunning),
            HKQuantityType(.distanceCycling),
            HKQuantityType(.distanceSwimming),
        ]
    }

    // MARK: - Messages from the page

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let body = message.body as? [String: Any], let type = body["type"] as? String else { return }
        switch type {
        case "health:request":
            let days = body["days"] as? Int ?? 30
            Task { await self.sendSnapshot(days: days) }
        case "health:live":
            Task { await self.startLiveHeartRate() }
        default:
            break
        }
    }

    // MARK: - Permission

    private func authorize() async -> Bool {
        guard HKHealthStore.isHealthDataAvailable() else {
            send(["type": "error", "message": "Apple Health isn’t available on this device."])
            return false
        }
        do {
            try await store.requestAuthorization(toShare: [], read: readTypes)
            return true
        } catch {
            send(["type": "error", "message": "Couldn’t get Apple Health permission: \(error.localizedDescription)"])
            return false
        }
    }

    // MARK: - Today + recent workouts

    private func sendSnapshot(days: Int) async {
        guard await authorize() else { return }

        let startOfDay = Calendar.current.startOfDay(for: Date())
        async let steps = todaySum(.stepCount, unit: .count(), since: startOfDay)
        async let energy = todaySum(.activeEnergyBurned, unit: .kilocalorie(), since: startOfDay)
        async let exercise = todaySum(.appleExerciseTime, unit: .minute(), since: startOfDay)
        async let distance = todaySum(.distanceWalkingRunning, unit: .meter(), since: startOfDay)
        async let workouts = recentWorkouts(days: days)
        async let latest = latestHeartRate()

        var payload: [String: Any] = [
            "type": "snapshot",
            "days": days,
            "today": [
                "steps": await steps,
                "activeEnergy": await energy,
                "exerciseMinutes": await exercise,
                "distance": await distance,
            ],
            "workouts": await workouts,
        ]
        if let hr = await latest {
            payload["latestHeartRate"] = hr
        }
        send(payload)
    }

    private func todaySum(_ id: HKQuantityTypeIdentifier, unit: HKUnit, since start: Date) async -> Double {
        let type = HKQuantityType(id)
        let predicate = HKQuery.predicateForSamples(withStart: start, end: nil, options: .strictStartDate)
        let descriptor = HKStatisticsQueryDescriptor(
            predicate: HKSamplePredicate.quantitySample(type: type, predicate: predicate),
            options: .cumulativeSum
        )
        do {
            let stats = try await descriptor.result(for: store)
            return stats?.sumQuantity()?.doubleValue(for: unit) ?? 0
        } catch {
            return 0
        }
    }

    private func recentWorkouts(days: Int) async -> [[String: Any]] {
        let start = Calendar.current.date(byAdding: .day, value: -days, to: Date()) ?? Date()
        let predicate = HKQuery.predicateForSamples(withStart: start, end: nil)
        let descriptor = HKSampleQueryDescriptor(
            predicates: [HKSamplePredicate.workout(predicate)],
            sortDescriptors: [SortDescriptor(\.endDate, order: .reverse)],
            limit: 100
        )
        guard let workouts = try? await descriptor.result(for: store) else { return [] }

        return workouts.map { w in
            var item: [String: Any] = [
                "type": name(for: w.workoutActivityType),
                "start": iso.string(from: w.startDate),
                "duration": w.duration,
                "source": w.sourceRevision.source.name,
            ]
            if let distanceType = distanceType(for: w.workoutActivityType),
               let meters = w.statistics(for: distanceType)?.sumQuantity()?.doubleValue(for: .meter()), meters > 0 {
                item["distance"] = meters
            }
            if let kcal = w.statistics(for: HKQuantityType(.activeEnergyBurned))?.sumQuantity()?.doubleValue(for: .kilocalorie()), kcal > 0 {
                item["energy"] = kcal
            }
            if let bpm = w.statistics(for: HKQuantityType(.heartRate))?.averageQuantity()?.doubleValue(for: bpmUnit) {
                item["avgHeartRate"] = bpm
            }
            return item
        }
    }

    private func latestHeartRate() async -> [String: Any]? {
        let descriptor = HKSampleQueryDescriptor(
            predicates: [HKSamplePredicate.quantitySample(type: HKQuantityType(.heartRate))],
            sortDescriptors: [SortDescriptor(\.endDate, order: .reverse)],
            limit: 1
        )
        guard let sample = try? await descriptor.result(for: store).first else { return nil }
        return heartRatePayload(sample)
    }

    // MARK: - Heart rate as it arrives

    /// Watches for new heart-rate samples. During a workout the Apple Watch syncs them
    /// to the iPhone every few minutes, and each batch is passed to the page.
    private func startLiveHeartRate() async {
        guard heartRateQuery == nil, await authorize() else { return }
        let type = HKQuantityType(.heartRate)
        let predicate = HKQuery.predicateForSamples(withStart: Date().addingTimeInterval(-3600), end: nil)
        let handler: (HKAnchoredObjectQuery, [HKSample]?, [HKDeletedObject]?, HKQueryAnchor?, Error?) -> Void = { [weak self] _, samples, _, _, _ in
            guard let self = self,
                  let latest = (samples as? [HKQuantitySample])?.max(by: { $0.endDate < $1.endDate }) else { return }
            var payload = self.heartRatePayload(latest)
            payload["type"] = "heartRate"
            self.send(payload)
        }
        let query = HKAnchoredObjectQuery(type: type, predicate: predicate, anchor: nil, limit: HKObjectQueryNoLimit, resultsHandler: handler)
        query.updateHandler = handler
        heartRateQuery = query
        store.execute(query)
    }

    private func heartRatePayload(_ sample: HKQuantitySample) -> [String: Any] {
        [
            "bpm": sample.quantity.doubleValue(for: bpmUnit),
            "date": iso.string(from: sample.endDate),
            "source": sample.sourceRevision.source.name,
        ]
    }

    // MARK: - Helpers

    private func send(_ payload: [String: Any]) {
        guard JSONSerialization.isValidJSONObject(payload),
              let data = try? JSONSerialization.data(withJSONObject: payload),
              let json = String(data: data, encoding: .utf8) else { return }
        DispatchQueue.main.async { [weak self] in
            self?.webView?.evaluateJavaScript("window.vibeHealthReceive && window.vibeHealthReceive(\(json));")
        }
    }

    private func distanceType(for type: HKWorkoutActivityType) -> HKQuantityType? {
        switch type {
        case .running, .walking, .hiking: return HKQuantityType(.distanceWalkingRunning)
        case .cycling: return HKQuantityType(.distanceCycling)
        case .swimming: return HKQuantityType(.distanceSwimming)
        default: return nil
        }
    }

    private func name(for type: HKWorkoutActivityType) -> String {
        switch type {
        case .running: return "Running"
        case .walking: return "Walking"
        case .hiking: return "Hiking"
        case .cycling: return "Cycling"
        case .swimming: return "Swimming"
        case .traditionalStrengthTraining: return "Strength Training"
        case .functionalStrengthTraining: return "Functional Strength"
        case .highIntensityIntervalTraining: return "HIIT"
        case .coreTraining: return "Core Training"
        case .yoga: return "Yoga"
        case .pilates: return "Pilates"
        case .elliptical: return "Elliptical"
        case .rowing: return "Rowing"
        case .stairClimbing: return "Stair Climbing"
        case .mixedCardio: return "Mixed Cardio"
        case .cooldown: return "Cooldown"
        case .dance, .socialDance, .cardioDance: return "Dance"
        case .cricket: return "Cricket"
        case .badminton: return "Badminton"
        case .tennis: return "Tennis"
        case .soccer: return "Football"
        case .basketball: return "Basketball"
        default: return "Workout"
        }
    }
}
