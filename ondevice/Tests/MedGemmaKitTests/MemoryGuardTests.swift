import XCTest
@testable import MedGemmaKit

final class MemoryGuardTests: XCTestCase {
    func testNoticeMentionsResearchOnly() {
        XCTAssertTrue(MedGemmaEngine.notice.contains("Research use only"))
    }
}
